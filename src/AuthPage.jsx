import React, { useState } from "react";
import { AlertTriangle, CheckCircle2, Eye, EyeOff, Laptop, Lock, LogIn, Mail, User, UserPlus, Users } from "lucide-react";
import {
  MAX_USERS,
  authErrorMessage,
  cloudEnabled,
  sendPasswordReset,
  signInWithEmail,
  signUpWithEmail,
} from "./firebase";

export default function AuthPage({ onContinueLocal }) {
  const [mode, setMode] = useState("login"); // "login" | "signup" | "reset"
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  function switchMode(next) {
    setMode(next);
    setError("");
    setInfo("");
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setInfo("");
    setBusy(true);
    try {
      if (mode === "login") {
        await signInWithEmail({ email, password });
      } else if (mode === "signup") {
        await signUpWithEmail({ name, email, password });
      } else {
        await sendPasswordReset(email);
        setInfo("Password reset link sent. Check your inbox (and spam folder).");
      }
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-shell">
      <div className="auth-layout">
        <section className="auth-brand">
          <div className="auth-logo-wrap">
            <img src="/logo.png" alt="CDS Buddy logo" className="brand-logo" />
          </div>
          <div className="eyebrow">IMA PREPARATION / 2027</div>
          <h1>CDS Buddy</h1>
          <p className="muted">
            Track your syllabus, run timed UPSC practice tests, and keep every update synced across all your devices.
          </p>
          <ul className="auth-features">
            <li><Users size={16} /> Private accounts for up to {MAX_USERS} users</li>
            <li><Laptop size={16} /> Real-time sync on mobile, tablet &amp; desktop</li>
            <li><Lock size={16} /> Isolated workspace &amp; offline caching per user</li>
          </ul>
        </section>

        <section className="panel auth-card">
          {!cloudEnabled && (
            <div className="notice">
              <AlertTriangle size={16} />
              <span>
                Firebase is not configured in this environment. Add your <code>VITE_FIREBASE_*</code> variables to enable
                multi-user sign-in and cloud sync.
              </span>
            </div>
          )}

          {mode !== "reset" && (
            <div className="auth-tabs" role="tablist" aria-label="Authentication mode">
              <button
                type="button"
                role="tab"
                aria-selected={mode === "login"}
                className={mode === "login" ? "active" : ""}
                onClick={() => switchMode("login")}
              >
                <LogIn size={15} /> Log in
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "signup"}
                className={mode === "signup" ? "active" : ""}
                onClick={() => switchMode("signup")}
              >
                <UserPlus size={15} /> Sign up
              </button>
            </div>
          )}

          <div className="auth-heading">
            <h2>
              {mode === "login"
                ? "Welcome back"
                : mode === "signup"
                  ? "Create your account"
                  : "Reset password"}
            </h2>
            <p className="muted">
              {mode === "login"
                ? "Log in to sync your preparation across devices."
                : mode === "signup"
                  ? `Register one of up to ${MAX_USERS} private CDS Buddy seats.`
                  : "Enter your account email to receive a reset link."}
            </p>
          </div>

          {error && (
            <div className="auth-alert error" role="alert">
              <AlertTriangle size={16} />
              <span>{error}</span>
            </div>
          )}
          {info && (
            <div className="auth-alert success" role="status">
              <CheckCircle2 size={16} />
              <span>{info}</span>
            </div>
          )}

          <form className="editor" onSubmit={handleSubmit}>
            {mode === "signup" && (
              <label htmlFor="auth-name">
                Full name
                <div className="input-icon-wrap">
                  <User size={15} />
                  <input
                    id="auth-name"
                    type="text"
                    required
                    autoComplete="name"
                    maxLength={80}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Arjun Verma"
                  />
                </div>
              </label>
            )}

            <label htmlFor="auth-email">
              Email address
              <div className="input-icon-wrap">
                <Mail size={15} />
                <input
                  id="auth-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                />
              </div>
            </label>

            {mode !== "reset" && (
              <label htmlFor="auth-password">
                Password
                <div className="input-icon-wrap pw-field">
                  <Lock size={15} />
                  <input
                    id="auth-password"
                    type={showPw ? "text" : "password"}
                    required
                    minLength={mode === "signup" ? 6 : undefined}
                    autoComplete={mode === "login" ? "current-password" : "new-password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === "signup" ? "At least 6 characters" : "Enter your password"}
                  />
                  <button
                    type="button"
                    className="pw-toggle"
                    aria-label={showPw ? "Hide password" : "Show password"}
                    onClick={() => setShowPw((v) => !v)}
                  >
                    {showPw ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </label>
            )}

            <button className="primary large" type="submit" disabled={busy || !cloudEnabled}>
              {busy
                ? "Please wait…"
                : mode === "login"
                  ? "Log in"
                  : mode === "signup"
                    ? "Create account"
                    : "Send reset link"}
            </button>
          </form>

          <div className="auth-links">
            {mode === "login" ? (
              <button type="button" className="ghost" onClick={() => switchMode("reset")}>
                Forgot password?
              </button>
            ) : (
              <button type="button" className="ghost" onClick={() => switchMode("login")}>
                Back to log in
              </button>
            )}
          </div>

          {!cloudEnabled && onContinueLocal && (
            <button type="button" className="secondary" onClick={onContinueLocal}>
              Continue in local browser mode
            </button>
          )}
        </section>
      </div>
    </div>
  );
}
