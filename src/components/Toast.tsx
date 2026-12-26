import { useToast } from "../context/ToastContext";
import "./Toast.css";

export function ToastViewport() {
  const { toast } = useToast();

  return (
    <div className="toast-region" aria-live="polite" aria-atomic="true">
      {toast && (
        <div key={toast.id} className="toast" role="status">
          <span className="toast__content">
            <span className="toast__dot" aria-hidden="true" />
            <span>{toast.text}</span>
          </span>
        </div>
      )}
    </div>
  );
}
