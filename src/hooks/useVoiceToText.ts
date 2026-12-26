import { useCallback, useEffect, useRef, useState } from "react";
import { downsampleTo16kPcmBase64 } from "../lib/pcm";
import {
  requestLiveTranscribeToken,
  transcribeVoiceNote,
} from "../services/leads";

export type VoiceLang = "bn-BD" | "en-US";
export type VoiceStatus = "idle" | "recording" | "processing";
export type VoiceEngine = "webspeech" | "gemini-live" | "recorder";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

interface WindowWithSpeech extends Window {
  SpeechRecognition?: SpeechRecognitionCtor;
  webkitSpeechRecognition?: SpeechRecognitionCtor;
}

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as WindowWithSpeech;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const commaIdx = result.indexOf(",");
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error("অডিও পড়া যায়নি।"));
    reader.readAsDataURL(blob);
  });
}

const MAX_RECORD_SECONDS = 60;
const GEMINI_LIVE_WS_BASE =
  "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained";

export interface UseVoiceToTextOptions {
  defaultLang?: VoiceLang;
  onFinalTranscript: (text: string) => void;
  disabled?: boolean;
  enableShortcut?: boolean;
}

export function useVoiceToText({
  defaultLang = "bn-BD",
  onFinalTranscript,
  disabled = false,
  enableShortcut = true,
}: UseVoiceToTextOptions) {
  const [lang, setLang] = useState<VoiceLang>(defaultLang);
  const [status, setStatus] = useState<VoiceStatus>("idle");
  const [interimText, setInterimText] = useState("");
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [engine, setEngine] = useState<VoiceEngine>(() =>
    getSpeechRecognitionCtor() ? "webspeech" : "gemini-live",
  );

  const onFinalRef = useRef(onFinalTranscript);
  onFinalRef.current = onFinalTranscript;

  const langRef = useRef(lang);
  langRef.current = lang;

  const engineRef = useRef(engine);
  engineRef.current = engine;

  // Web Speech refs
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const finalizedIndexRef = useRef<number>(0);

  // Gemini Live WebSocket + Web Audio refs
  const wsRef = useRef<WebSocket | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const liveStoppingRef = useRef(false);
  const liveCloseTimerRef = useRef<number | null>(null);

  // Batch MediaRecorder fallback refs
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  const speechCtor = getSpeechRecognitionCtor();
  const hasAudioCapture =
    typeof navigator !== "undefined" &&
    Boolean(navigator.mediaDevices?.getUserMedia);
  const hasMediaRecorder =
    hasAudioCapture && typeof MediaRecorder !== "undefined";

  const isSupported = Boolean(speechCtor || hasAudioCapture);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (liveCloseTimerRef.current !== null) {
      window.clearTimeout(liveCloseTimerRef.current);
      liveCloseTimerRef.current = null;
    }
  }, []);

  const stopStream = useCallback(() => {
    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }, []);

  const closeLiveWs = useCallback(() => {
    if (liveCloseTimerRef.current !== null) {
      window.clearTimeout(liveCloseTimerRef.current);
      liveCloseTimerRef.current = null;
    }
    if (wsRef.current) {
      const ws = wsRef.current;
      wsRef.current = null;
      ws.onopen = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
      if (
        ws.readyState === WebSocket.OPEN ||
        ws.readyState === WebSocket.CONNECTING
      ) {
        ws.close();
      }
    }
  }, []);

  const stopRecording = useCallback(() => {
    clearTimer();

    if (recognitionRef.current) {
      setStatus("processing");
      try {
        recognitionRef.current.stop();
      } catch {
        setStatus("idle");
        setInterimText("");
        recognitionRef.current = null;
      }
      return;
    }

    if (wsRef.current) {
      liveStoppingRef.current = true;
      setStatus("processing");
      stopStream();

      if (wsRef.current.readyState === WebSocket.OPEN) {
        try {
          wsRef.current.send(
            JSON.stringify({ realtimeInput: { audioStreamEnd: true } }),
          );
        } catch {
          // ignore
        }
        // Wait briefly for final transcript flush, then close cleanly
        liveCloseTimerRef.current = window.setTimeout(() => {
          closeLiveWs();
          liveStoppingRef.current = false;
          setInterimText("");
          setStatus("idle");
        }, 1800);
      } else {
        closeLiveWs();
        liveStoppingRef.current = false;
        setInterimText("");
        setStatus("idle");
      }
      return;
    }

    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      setStatus("processing");
      recorderRef.current.stop();
    }
  }, [clearTimer, closeLiveWs, stopStream]);

  const startMediaRecorder = useCallback(async () => {
    setError(null);
    setInterimText("");
    setSeconds(0);
    chunksRef.current = [];

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const mimeType = MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : MediaRecorder.isTypeSupported("audio/mp4")
          ? "audio/mp4"
          : "";

      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = async () => {
        clearTimer();
        stopStream();
        recorderRef.current = null;

        const recordedMime = recorder.mimeType || mimeType || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: recordedMime });
        chunksRef.current = [];

        if (blob.size === 0) {
          setStatus("idle");
          return;
        }

        setStatus("processing");
        try {
          const base64 = await blobToBase64(blob);
          const text = await transcribeVoiceNote(
            base64,
            recordedMime,
            langRef.current,
          );
          if (text.trim()) {
            onFinalRef.current(text.trim());
          } else {
            setError("কোনো কথা বোঝা যায়নি। আবার চেষ্টা করুন।");
          }
        } catch (err) {
          setError(
            err instanceof Error
              ? err.message
              : "ভয়েস থেকে লেখা তৈরি করা যায়নি।",
          );
        } finally {
          setStatus("idle");
        }
      };

      recorderRef.current = recorder;
      recorder.start();
      setStatus("recording");

      timerRef.current = window.setInterval(() => {
        setSeconds((prev) => {
          const next = prev + 1;
          if (next >= MAX_RECORD_SECONDS) {
            stopRecording();
          }
          return next;
        });
      }, 1000);
    } catch {
      stopStream();
      setError("মাইক্রোফোনের অনুমতি দিন, তারপর আবার চেষ্টা করুন।");
      setStatus("idle");
    }
  }, [clearTimer, stopRecording, stopStream]);

  const startGeminiLiveStream = useCallback(async () => {
    setError(null);
    setInterimText("");
    setSeconds(0);
    liveStoppingRef.current = false;
    setStatus("processing");

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;
    } catch {
      stopStream();
      setError("মাইক্রোফোনের অনুমতি দিন, তারপর আবার চেষ্টা করুন।");
      setStatus("idle");
      return;
    }

    let tokenInfo: { token: string; model: string; languageCode: string };
    try {
      tokenInfo = await requestLiveTranscribeToken(langRef.current);
    } catch (err) {
      stopStream();
      const msg = err instanceof Error ? err.message : "";
      if (msg.includes("Gemini API Key")) {
        setError(msg);
        setStatus("idle");
        return;
      }
      // Fall back to batch MediaRecorder if token minting fails transiently
      if (hasMediaRecorder) {
        setEngine("recorder");
        void startMediaRecorder();
      } else {
        setError("লাইভ ভয়েস সংযোগ ব্যর্থ হয়েছে। আবার চেষ্টা করুন।");
        setStatus("idle");
      }
      return;
    }

    const wsUrl = `${GEMINI_LIVE_WS_BASE}?access_token=${encodeURIComponent(tokenInfo.token)}`;
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    let setupReady = false;
    const pendingChunks: string[] = [];

    const startAudioCapture = () => {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        const ctx = new AudioCtx();
        audioCtxRef.current = ctx;

        const source = ctx.createMediaStreamSource(stream);
        // 4096 samples @ 48kHz ≈ 85ms chunks for low-latency streaming
        const processor = ctx.createScriptProcessor(4096, 1, 1);
        processorRef.current = processor;

        processor.onaudioprocess = (event) => {
          if (liveStoppingRef.current) return;
          const input = event.inputBuffer.getChannelData(0);
          const pcmBase64 = downsampleTo16kPcmBase64(input, ctx.sampleRate);

          if (setupReady && ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                realtimeInput: {
                  audio: {
                    data: pcmBase64,
                    mimeType: "audio/pcm;rate=16000",
                  },
                },
              }),
            );
          } else if (pendingChunks.length < 30) {
            pendingChunks.push(pcmBase64);
          }
        };

        source.connect(processor);
        processor.connect(ctx.destination);
      } catch {
        stopStream();
        closeLiveWs();
        setError("অডিও ক্যাপচার শুরু করা যায়নি।");
        setStatus("idle");
      }
    };

    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          setup: {
            model: tokenInfo.model,
            generationConfig: {
              responseModalities: ["TEXT"],
            },
            inputAudioTranscription: {
              languageCodes: [tokenInfo.languageCode],
            },
          },
        }),
      );
      startAudioCapture();
    };

    ws.onmessage = async (event) => {
      try {
        const raw =
          typeof event.data === "string"
            ? event.data
            : event.data instanceof Blob
              ? await event.data.text()
              : "";
        if (!raw) return;

        const msg = JSON.parse(raw) as {
          setupComplete?: unknown;
          serverContent?: {
            interimInputTranscription?: { text?: string };
            inputTranscription?: { text?: string };
            turnComplete?: boolean;
            generationComplete?: boolean;
          };
        };

        if (msg.setupComplete && !setupReady) {
          setupReady = true;
          setStatus("recording");
          while (pendingChunks.length > 0 && ws.readyState === WebSocket.OPEN) {
            const chunk = pendingChunks.shift()!;
            ws.send(
              JSON.stringify({
                realtimeInput: {
                  audio: {
                    data: chunk,
                    mimeType: "audio/pcm;rate=16000",
                  },
                },
              }),
            );
          }
          return;
        }

        const sc = msg.serverContent;
        if (!sc) return;

        if (sc.interimInputTranscription?.text !== undefined) {
          setInterimText(sc.interimInputTranscription.text.trim());
        }

        if (sc.inputTranscription?.text) {
          const finalText = sc.inputTranscription.text.trim();
          if (finalText) {
            onFinalRef.current(finalText);
          }
          setInterimText("");
        }

        if (
          liveStoppingRef.current &&
          (sc.turnComplete || sc.generationComplete)
        ) {
          closeLiveWs();
          liveStoppingRef.current = false;
          setInterimText("");
          setStatus("idle");
        }
      } catch {
        // ignore malformed server frame
      }
    };

    ws.onerror = () => {
      stopStream();
      closeLiveWs();
      if (!setupReady && hasMediaRecorder) {
        setEngine("recorder");
        void startMediaRecorder();
      } else {
        setError("লাইভ ভয়েস সংযোগ বিচ্ছিন্ন হয়েছে। আবার চেষ্টা করুন।");
        setInterimText("");
        setStatus("idle");
      }
    };

    ws.onclose = () => {
      stopStream();
      if (wsRef.current === ws) {
        wsRef.current = null;
      }
      liveStoppingRef.current = false;
      setInterimText("");
      setStatus("idle");
    };
  }, [closeLiveWs, hasMediaRecorder, startMediaRecorder, stopStream]);

  const startWebSpeech = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;

    setError(null);
    setInterimText("");
    finalizedIndexRef.current = 0;

    const recognition = new Ctor();
    recognition.lang = langRef.current;
    recognition.continuous = true;
    recognition.interimResults = true;

    let switchedToLive = false;

    recognition.onresult = (event) => {
      let finalChunk = "";
      let interimChunk = "";

      const startIdx = Math.max(event.resultIndex, finalizedIndexRef.current);
      for (let i = startIdx; i < event.results.length; i++) {
        const res = event.results[i];
        const transcript = res[0]?.transcript ?? "";
        if (res.isFinal) {
          finalChunk += transcript;
          finalizedIndexRef.current = i + 1;
        } else {
          interimChunk += transcript;
        }
      }

      setInterimText(interimChunk.trim());
      if (finalChunk.trim()) {
        onFinalRef.current(finalChunk.trim());
      }
    };

    recognition.onerror = (event) => {
      // Chromium forks (Brave, Arc, Edge, Linux Chromium) fail Web Speech API with
      // "network" or "service-not-allowed". Seamlessly switch to real-time Gemini Live!
      if (
        hasAudioCapture &&
        (event.error === "network" ||
          event.error === "service-not-allowed" ||
          event.error === "language-not-supported" ||
          event.error === "bad-grammar")
      ) {
        switchedToLive = true;
        recognitionRef.current = null;
        setEngine("gemini-live");
        setInterimText("");
        void startGeminiLiveStream();
        return;
      }

      if (event.error === "not-allowed") {
        setError("মাইক্রোফোনের অনুমতি দিন, তারপর আবার চেষ্টা করুন।");
      } else if (event.error === "audio-capture") {
        setError("কোনো মাইক্রোফোন পাওয়া যায়নি। মাইক্রোফোন চেক করুন।");
      } else if (event.error === "no-speech") {
        setError("নীরবতা থাকায় ভয়েস বন্ধ হয়েছে। আবার বলতে ট্যাপ করুন।");
      } else if (event.error !== "aborted") {
        setError("ভয়েস ইনপুট ব্যর্থ হয়েছে। আবার চেষ্টা করুন।");
      }

      setStatus("idle");
      setInterimText("");
      recognitionRef.current = null;
    };

    recognition.onend = () => {
      if (switchedToLive) return;
      setStatus("idle");
      setInterimText("");
      recognitionRef.current = null;
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
      setStatus("recording");
    } catch {
      recognitionRef.current = null;
      if (hasAudioCapture) {
        setEngine("gemini-live");
        void startGeminiLiveStream();
      } else {
        setError("ভয়েস চালু করা যায়নি। আবার চেষ্টা করুন।");
        setStatus("idle");
      }
    }
  }, [hasAudioCapture, startGeminiLiveStream]);

  const startRecording = useCallback(() => {
    if (disabled || status !== "idle") return;
    if (!isSupported) {
      setError("এই ব্রাউজারে ভয়েস ইনপুট সাপোর্ট করে না।");
      return;
    }

    if (engineRef.current === "webspeech" && speechCtor) {
      startWebSpeech();
    } else if (engineRef.current === "gemini-live" && hasAudioCapture) {
      void startGeminiLiveStream();
    } else if (hasMediaRecorder) {
      void startMediaRecorder();
    }
  }, [
    disabled,
    hasAudioCapture,
    hasMediaRecorder,
    isSupported,
    speechCtor,
    startGeminiLiveStream,
    startMediaRecorder,
    startWebSpeech,
    status,
  ]);

  const toggleRecording = useCallback(() => {
    if (disabled || status === "processing") return;
    if (status === "recording") {
      stopRecording();
    } else {
      startRecording();
    }
  }, [disabled, startRecording, status, stopRecording]);

  const toggleLang = useCallback(() => {
    setLang((prev) => (prev === "bn-BD" ? "en-US" : "bn-BD"));
  }, []);

  // Keyboard shortcut: Ctrl+M toggles voice recording
  useEffect(() => {
    if (!enableShortcut || disabled || !isSupported) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && !e.altKey && !e.metaKey && e.key.toLowerCase() === "m") {
        e.preventDefault();
        toggleRecording();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [disabled, enableShortcut, isSupported, toggleRecording]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      clearTimer();
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // ignore
        }
        recognitionRef.current = null;
      }
      closeLiveWs();
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        recorderRef.current.onstop = null;
        recorderRef.current.stop();
      }
      stopStream();
    };
  }, [clearTimer, closeLiveWs, stopStream]);

  return {
    lang,
    setLang,
    toggleLang,
    status,
    engine,
    isStreaming: engine !== "recorder",
    interimText,
    seconds,
    error,
    isSupported,
    startRecording,
    stopRecording,
    toggleRecording,
  };
}
