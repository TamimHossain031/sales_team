import { useCallback, useEffect, useId, useRef } from "react";
import { asciiToBanglaDigits } from "../lib/bangla";
import { useVoiceToText } from "../hooks/useVoiceToText";
import "./Input.css";
import "./VoiceTextArea.css";

interface VoiceTextAreaProps {
  label: string;
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  error?: string | null;
  disabled?: boolean;
  required?: boolean;
  compact?: boolean;
  enableShortcut?: boolean;
}

export function VoiceTextArea({
  label,
  value,
  onChange,
  placeholder,
  error,
  disabled = false,
  required = false,
  compact = false,
  enableShortcut = true,
}: VoiceTextAreaProps) {
  const fieldId = useId();
  const errorId = `${fieldId}-error`;
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const valueRef = useRef(value);
  valueRef.current = value;

  const handleFinalTranscript = useCallback(
    (chunk: string) => {
      const current = valueRef.current;
      const merged = current.trim() ? `${current.trim()} ${chunk}` : chunk;
      onChange(merged);
    },
    [onChange],
  );

  const voice = useVoiceToText({
    defaultLang: "bn-BD",
    onFinalTranscript: handleFinalTranscript,
    disabled,
    enableShortcut,
  });

  // Auto-resize textarea as text grows
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 240)}px`;
  }, [value]);

  const formattedTimer = `${asciiToBanglaDigits(Math.floor(voice.seconds / 60))}:${asciiToBanglaDigits(
    String(voice.seconds % 60).padStart(2, "0"),
  )}`;

  const combinedError = error || voice.error;

  const micTooltip =
    voice.status === "recording"
      ? "Stop Recording (Ctrl+M)"
      : voice.status === "processing"
        ? "প্রসেস হচ্ছে..."
        : "ভয়েস নোট শুরু করুন (Ctrl+M)";

  return (
    <div className="field">
      <label className="field__label" htmlFor={fieldId}>
        {label}
      </label>

      <div
        className={`voice-box ${combinedError ? "voice-box--error" : ""} ${
          voice.status === "recording" ? "voice-box--recording" : ""
        }`.trim()}
      >
        <textarea
          ref={textareaRef}
          id={fieldId}
          className={`voice-box__textarea ${compact ? "voice-box__textarea--compact" : ""}`}
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          required={required}
          rows={compact ? 2 : 3}
          aria-invalid={combinedError ? true : undefined}
          aria-describedby={combinedError ? errorId : undefined}
        />

        {voice.interimText && (
          <div className="voice-box__interim" aria-live="polite">
            {voice.interimText}
          </div>
        )}

        {voice.isSupported && (
          <div className="voice-box__toolbar">
            <div className="voice-box__left">
              <button
                type="button"
                className="voice-box__lang"
                disabled={disabled || voice.status !== "idle"}
                title="ভাষা পরিবর্তন করুন (বাংলা / English)"
                onClick={voice.toggleLang}
              >
                {voice.lang === "bn-BD" ? "বাংলা" : "EN"}
              </button>

              {voice.status === "recording" ? (
                <span className="voice-box__status" aria-live="polite">
                  <span className="voice-wave" aria-hidden="true">
                    <span className="voice-wave__bar" />
                    <span className="voice-wave__bar" />
                    <span className="voice-wave__bar" />
                    <span className="voice-wave__bar" />
                  </span>
                  <span className="tabular-nums">
                    {voice.useWebSpeech
                      ? "শুনছি..."
                      : `রেকর্ড হচ্ছে ${formattedTimer}`}
                  </span>
                </span>
              ) : voice.status === "processing" ? (
                <span
                  className="voice-box__status voice-box__status--processing"
                  aria-live="polite"
                >
                  লেখা হচ্ছে...
                </span>
              ) : (
                <span className="voice-box__hint">ভয়েস (Ctrl+M)</span>
              )}
            </div>

            <button
              type="button"
              className={`voice-mic ${voice.status === "recording" ? "voice-mic--recording" : ""}`}
              disabled={disabled || voice.status === "processing"}
              title={micTooltip}
              aria-label={micTooltip}
              aria-pressed={voice.status === "recording"}
              onClick={voice.toggleRecording}
            >
              {voice.status === "processing" ? (
                <span className="voice-mic__spinner" aria-hidden="true" />
              ) : voice.status === "recording" ? (
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 16 16"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <rect x="3" y="3" width="10" height="10" rx="2" />
                </svg>
              ) : (
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                  <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                  <line x1="12" x2="12" y1="19" y2="22" />
                </svg>
              )}
            </button>
          </div>
        )}
      </div>

      {combinedError && (
        <p id={errorId} className="field__error" role="alert">
          {combinedError}
        </p>
      )}
    </div>
  );
}
