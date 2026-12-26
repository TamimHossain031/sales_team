import { useCallback, useEffect, useRef, useState } from "react";
import { asciiToBanglaDigits } from "../lib/bangla";
import { transcribeVoiceNote } from "../services/leads";
import "./VoiceNoteButton.css";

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

interface VoiceNoteButtonProps {
  onTranscript: (text: string) => void;
  disabled?: boolean;
}

const MAX_RECORD_SECONDS = 60;

export function VoiceNoteButton({
  onTranscript,
  disabled = false,
}: VoiceNoteButtonProps) {
  const [state, setState] = useState<"idle" | "listening" | "transcribing">(
    "idle",
  );
  const [fallbackToRecorder, setFallbackToRecorder] = useState(false);
  const [interimText, setInterimText] = useState("");
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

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

  const stopActive = useCallback(() => {
    clearTimer();
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore if already stopped
      }
      recognitionRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
  }, [clearTimer]);

  // Cleanup mic resources on unmount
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

  const startMediaRecorder = async () => {
    setError(null);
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
          setState("idle");
          return;
        }

        setState("transcribing");
        try {
          const base64 = await blobToBase64(blob);
          const text = await transcribeVoiceNote(base64, recordedMime);
          if (text.trim()) {
            onTranscript(text.trim());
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
          setState("idle");
        }
      };

      recorderRef.current = recorder;
      recorder.start();
      setState("listening");

      timerRef.current = window.setInterval(() => {
        setSeconds((prev) => {
          const next = prev + 1;
          if (next >= MAX_RECORD_SECONDS) {
            stopActive();
          }
          return next;
        });
      }, 1000);
    } catch {
      stopStream();
      setError("মাইক্রোফোনের অনুমতি দিন, তারপর আবার চেষ্টা করুন।");
      setState("idle");
    }
  };

  const startWebSpeech = () => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;

    setError(null);
    setInterimText("");

    const recognition = new Ctor();
    recognition.lang = "bn-BD";
    recognition.continuous = true;
    recognition.interimResults = true;

    let switchedToFallback = false;

    recognition.onresult = (event) => {
      let finalChunk = "";
      let interimChunk = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const text = res[0]?.transcript ?? "";
        if (res.isFinal) {
          finalChunk += text;
        } else {
          interimChunk += text;
        }
      }
      setInterimText(interimChunk.trim());
      if (finalChunk.trim()) {
        onTranscript(finalChunk.trim());
      }
    };

    recognition.onerror = (event) => {
      // Chromium forks (Brave, Arc, Edge, etc.) often fail Web Speech API with
      // "network" or "service-not-allowed". Seamlessly switch to MediaRecorder + Gemini.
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
        setError("কোনো মাইক্রোফোন পাওয়া যায়নি। মাইক্রোফোন সংযুক্ত আছে কিনা দেখুন।");
      } else if (event.error === "no-speech") {
        setError("কোনো কথা শোনা যায়নি। আবার চেষ্টা করুন।");
      } else if (event.error !== "aborted") {
        setError("ভয়েস ইনপুট ব্যর্থ হয়েছে। আবার চেষ্টা করুন বা টাইপ করুন।");
      }
      setState("idle");
      setInterimText("");
      recognitionRef.current = null;
    };

    recognition.onend = () => {
      if (switchedToFallback) return;
      setState("idle");
      setInterimText("");
      recognitionRef.current = null;
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
      setState("listening");
    } catch {
      recognitionRef.current = null;
      if (hasMediaRecorder) {
        setFallbackToRecorder(true);
        void startMediaRecorder();
      } else {
        setError("ভয়েস চালু করা যায়নি। আবার চেষ্টা করুন।");
        setState("idle");
      }
    }
  };

  if (!isSupported) return null;

  const handleToggle = () => {
    if (state === "listening") {
      stopActive();
      return;
    }
    if (state === "transcribing") return;

    if (useWebSpeech) {
      startWebSpeech();
    } else {
      void startMediaRecorder();
    }
  };

  const formattedTimer = `${asciiToBanglaDigits(Math.floor(seconds / 60))}:${asciiToBanglaDigits(
    String(seconds % 60).padStart(2, "0"),
  )}`;

  return (
    <div className="voice-note">
      <div className="voice-note__bar">
        <button
          type="button"
          className={`voice-note__btn ${state === "listening" ? "voice-note__btn--recording" : ""}`}
          disabled={disabled || state === "transcribing"}
          aria-pressed={state === "listening"}
          onClick={handleToggle}
        >
          {state === "listening" ? (
            <>
              <span className="voice-note__dot" aria-hidden="true" />
              <span>
                {useWebSpeech
                  ? "শুনছি... থামাতে ট্যাপ করুন"
                  : `রেকর্ড হচ্ছে ${formattedTimer} — থামান`}
              </span>
            </>
          ) : state === "transcribing" ? (
            <span>ভয়েস থেকে লেখা হচ্ছে...</span>
          ) : (
            <span>🎤 ভয়েস দিয়ে বলুন</span>
          )}
        </button>

        {state === "idle" && (
          <span className="voice-note__status">বাংলায় বলুন</span>
        )}
      </div>

      {interimText && (
        <p className="voice-note__interim" aria-live="polite">
          শুনছি: {interimText}
        </p>
      )}

      {error && (
        <p className="field__error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
