import { useCallback, useEffect, useRef, useState } from "react";
import { transcribeVoiceNote } from "../services/leads";

export type VoiceLang = "bn-BD" | "en-US";
export type VoiceStatus = "idle" | "recording" | "processing";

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
  const [fallbackToRecorder, setFallbackToRecorder] = useState(false);

  const onFinalRef = useRef(onFinalTranscript);
  onFinalRef.current = onFinalTranscript;

  const langRef = useRef(lang);
  langRef.current = lang;

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const finalizedIndexRef = useRef<number>(0);

  const speechCtor = getSpeechRecognitionCtor();
  const hasMediaRecorder =
    typeof navigator !== "undefined" &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== "undefined";

  const useWebSpeech = Boolean(speechCtor) && !fallbackToRecorder;
  const isSupported = Boolean(speechCtor || hasMediaRecorder);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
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

    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      setStatus("processing");
      recorderRef.current.stop();
    }
  }, [clearTimer]);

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

    let switchedToFallback = false;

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
      // Seamlessly switch to MediaRecorder + Gemini if browser Web Speech service fails
      if (
        hasMediaRecorder &&
        (event.error === "network" ||
          event.error === "service-not-allowed" ||
          event.error === "language-not-supported" ||
          event.error === "bad-grammar")
      ) {
        switchedToFallback = true;
        recognitionRef.current = null;
        setFallbackToRecorder(true);
        setInterimText("");
        void startMediaRecorder();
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
      if (switchedToFallback) return;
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
      if (hasMediaRecorder) {
        setFallbackToRecorder(true);
        void startMediaRecorder();
      } else {
        setError("ভয়েস চালু করা যায়নি। আবার চেষ্টা করুন।");
        setStatus("idle");
      }
    }
  }, [hasMediaRecorder, startMediaRecorder]);

  const startRecording = useCallback(() => {
    if (disabled || status !== "idle") return;
    if (!isSupported) {
      setError("এই ব্রাউজারে ভয়েস ইনপুট সাপোর্ট করে না।");
      return;
    }
    if (useWebSpeech) {
      startWebSpeech();
    } else {
      void startMediaRecorder();
    }
  }, [disabled, isSupported, startMediaRecorder, startWebSpeech, status, useWebSpeech]);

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
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        recorderRef.current.onstop = null;
        recorderRef.current.stop();
      }
      stopStream();
    };
  }, [clearTimer, stopStream]);

  return {
    lang,
    setLang,
    toggleLang,
    status,
    interimText,
    seconds,
    error,
    isSupported,
    useWebSpeech,
    startRecording,
    stopRecording,
    toggleRecording,
  };
}
