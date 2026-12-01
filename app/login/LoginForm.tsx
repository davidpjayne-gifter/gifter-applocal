"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";

type LoginFormProps = {
  nextPath: string;
};

const AGE_OPTIONS = [
  { value: "13-17", label: "13–17" },
  { value: "18-24", label: "18–24" },
  { value: "25-34", label: "25–34" },
  { value: "35-44", label: "35–44" },
  { value: "45-54", label: "45–54" },
  { value: "55-64", label: "55–64" },
  { value: "65+", label: "65+" },
];

export default function LoginForm({ nextPath }: LoginFormProps) {
  const [email, setEmail] = useState("");
  const [gender, setGender] = useState("");
  const [ageRange, setAgeRange] = useState("");
  const [status, setStatus] = useState<null | "sent" | "error">(null);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [emailTouched, setEmailTouched] = useState(false);
  const [attemptedSubmit, setAttemptedSubmit] = useState(false);
  const [resendCountdown, setResendCountdown] = useState(0);

  const emailIsValid = useMemo(() => {
    const value = email.trim();
    if (!value) return false;
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  }, [email]);

  useEffect(() => {
    if (resendCountdown <= 0) return;
    const timer = setInterval(() => {
      setResendCountdown((current) => Math.max(0, current - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCountdown]);

  async function sendLink(nextEmail: string) {
    const computedBaseUrl = process.env.NEXT_PUBLIC_APP_URL || window.location.origin;
    const { error } = await supabase.auth.signInWithOtp({
      email: nextEmail,
      options: {
        emailRedirectTo: `${computedBaseUrl}/auth/callback`,
      },
    });

    if (error) {
      setLoading(false);
      setStatus("error");
      setMessage(error.message);
      return;
    }

    setLoading(false);
    setStatus("sent");
    setMessage("");
    setResendCountdown(15);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;

    setAttemptedSubmit(true);

    const nextEmail = email.trim();
    if (!nextEmail || !emailIsValid) {
      setStatus("error");
      setMessage("Please enter a valid email address.");
      return;
    }
    if (!gender || !ageRange) {
      setStatus("error");
      setMessage("Please select your gender and age range.");
      return;
    }

    setStatus(null);
    setMessage("");
    setLoading(true);

    await sendLink(nextEmail);
  }

  async function handleResend() {
    if (loading || resendCountdown > 0) return;
    const nextEmail = email.trim();
    if (!nextEmail || !emailIsValid) {
      setStatus("error");
      setMessage("Please enter a valid email address.");
      return;
    }
    if (!gender || !ageRange) {
      setStatus("error");
      setMessage("Please select your gender and age range.");
      return;
    }
    setStatus(null);
    setMessage("");
    setLoading(true);
    await sendLink(nextEmail);
  }

  function handleUseDifferentEmail() {
    setStatus(null);
    setMessage("");
    setResendCountdown(0);
    setAttemptedSubmit(false);
    setEmailTouched(false);
  }

  const inputBase = "field-control";
  const labelBase = "field-label";
  const selectBase = "field-control";

  const showEmailError = (emailTouched || attemptedSubmit) && !emailIsValid;
  const canSubmit = emailIsValid && gender && ageRange;

  return (
    <div className="group px-4 py-5">
      {status === "sent" ? (
        <div className="flex flex-col gap-4 text-sm">
          <div className="rounded-xl px-4 py-3" style={{ background: "var(--success-soft)", color: "var(--success)" }}>
            <div className="headline">Check your email</div>
            <div className="subhead mt-1" style={{ color: "inherit" }}>
              We sent a secure sign-in link to {email.trim() || "your email"}.
            </div>
            <div className="footnote mt-1" style={{ color: "inherit" }}>
              It can take up to a minute. Check spam or promotions if you don’t see it.
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={handleResend}
              disabled={loading || resendCountdown > 0}
              className="btn btn-primary"
            >
              {resendCountdown > 0 ? `Resend link (${resendCountdown}s)` : "Resend link"}
            </button>
            <button
              type="button"
              onClick={handleUseDifferentEmail}
              className="btn btn-plain"
            >
              Use a different email
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="grid gap-2">
            <label className={labelBase} htmlFor="email">
              Email
            </label>
            <input
              id="email"
              name="email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              onBlur={() => setEmailTouched(true)}
              placeholder="you@example.com"
              autoComplete="email"
              className={inputBase}
            />
            {showEmailError && (
              <p className="text-xs font-semibold text-rose-600">
                Please enter a valid email address.
              </p>
            )}
          </div>

          <div className="grid gap-2">
            <label className={labelBase} htmlFor="gender">
              Gender
            </label>
            <select
              id="gender"
              name="gender"
              value={gender}
              onChange={(event) => setGender(event.target.value)}
              className={selectBase}
              required
            >
              <option value="">Select gender</option>
              <option value="male">Male</option>
              <option value="female">Female</option>
              <option value="prefer_not_to_say">Prefer not to say</option>
            </select>
          </div>

          <div className="grid gap-2">
            <label className={labelBase} htmlFor="ageRange">
              Age range
            </label>
            <select
              id="ageRange"
              name="ageRange"
              value={ageRange}
              onChange={(event) => setAgeRange(event.target.value)}
              className={selectBase}
              required
            >
              <option value="">Select age range</option>
              {AGE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <button
            type="submit"
            disabled={loading || !canSubmit}
            className="btn btn-primary"
          >
            {loading ? "Sending..." : "Send my sign-in link"}
          </button>

          <p className="footnote text-center">We’ll only email you sign-in links. No spam.</p>

          {status === "error" && (
            <div className="rounded-xl px-4 py-3 text-sm font-semibold" style={{ background: "var(--danger-soft)", color: "var(--danger)" }}>
              {message}
            </div>
          )}
        </form>
      )}
    </div>
  );
}
