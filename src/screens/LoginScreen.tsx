import { useState, type FormEvent } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { isSupabaseConfigured } from "../lib/supabase";
import { Input } from "../components/Input";
import { Button } from "../components/Button";
import "./LoginScreen.css";

export function LoginScreen() {
  const { user, loading, signIn } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!loading && user) {
    return <Navigate to="/" replace />;
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!email.trim() || !password) {
      setError("ইমেইল এবং পাসওয়ার্ড দিন।");
      return;
    }

    setSubmitting(true);
    const result = await signIn(email, password);
    setSubmitting(false);

    if (result.error) {
      setError(result.error);
    }
  };

  return (
    <div className="login-page">
      <div className="login-card">
        <div>
          <h1>ফলো-আপ</h1>
          <p className="login-card__subtitle">
            আপনার সেলস অ্যাকাউন্ট দিয়ে লগ ইন করুন
          </p>
        </div>

        {!isSupabaseConfigured && (
          <div className="login-card__notice" role="status">
            Supabase সংযোগ কনফিগার করা হয়নি। .env ফাইলে VITE_SUPABASE_URL ও
            VITE_SUPABASE_ANON_KEY যুক্ত করুন।
          </div>
        )}

        <form className="login-card__form" onSubmit={handleSubmit} noValidate>
          {error && (
            <div className="sheet-form__error" role="alert">
              {error}
            </div>
          )}

          <Input
            label="ইমেইল"
            type="email"
            autoComplete="email"
            placeholder="name@company.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />

          <Input
            label="পাসওয়ার্ড"
            type="password"
            autoComplete="current-password"
            placeholder="••••••••"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />

          <Button type="submit" variant="primary" fullWidth loading={submitting}>
            লগ ইন করুন
          </Button>
        </form>
      </div>
    </div>
  );
}
