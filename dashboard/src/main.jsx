import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { api, setUnauthorizedHandler } from "./api.js";
import { Overview, Requests, Providers, Tokens, Settings } from "./pages.jsx";
import "./styles.css";

function Login({ onLogin }) {
  const [secret, setSecret] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      await api("/api/auth/login", { method: "POST", body: { token: secret } });
      onLogin();
    } catch (err) {
      setError(err.message);
    } finally { setBusy(false); }
  }

  return (
    <div className="login-wrap">
      <form className="login-card" onSubmit={submit}>
        <div className="login-logo">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <rect x="4" y="10" width="16" height="10" rx="2" /><path d="M8 10V7a4 4 0 1 1 8 0v3" />
          </svg>
        </div>
        <h1>markovsrouter</h1>
        <p className="login-sub">Enter the admin secret to continue</p>
        <input
          type="password" autoFocus placeholder="Admin secret" value={secret}
          onChange={(e) => setSecret(e.target.value)} />
        {error && <div className="form-error">{error}</div>}
        <button className="btn btn-primary btn-block" disabled={busy || !secret}>
          {busy ? "Checking…" : "Unlock"}
        </button>
      </form>
    </div>
  );
}

const NAV = [
  { id: "overview", label: "Activity", icon: "M3 13h4v8H3zM10 3h4v18h-4zM17 9h4v12h-4z" },
  { id: "requests", label: "Requests", icon: "M4 6h16M4 12h16M4 18h10" },
  { id: "providers", label: "Providers", icon: "M4 7h16v12H4zM8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" },
  { id: "tokens", label: "API keys", icon: "M15 7a4 4 0 1 1-3.5 5.8L7 14l-2 2-2-1v-3l8.2-3.5A4 4 0 0 1 15 7z" },
  { id: "settings", label: "Settings", icon: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9v.1a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" },
];

function Shell({ onLogout }) {
  const [view, setView] = useState("overview");
  const [dark, setDark] = useState(localStorage.getItem("rt_theme") === "dark");

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    localStorage.setItem("rt_theme", dark ? "dark" : "light");
  }, [dark]);

  return (
    <div className="shell">
      <a className="skip-link" href="#main">Skip to content</a>
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-dot" />
          <span>markovsrouter</span>
        </div>
        <nav>
          {NAV.map((n) => (
            <button key={n.id} className={"nav-item" + (view === n.id ? " active" : "")} aria-current={view === n.id ? "page" : undefined} onClick={() => setView(n.id)}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d={n.icon} />
              </svg>
              {n.label}
            </button>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div className="theme-seg">
            <button className={!dark ? "active" : ""} title="Light" onClick={() => setDark(false)}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
              </svg>
            </button>
            <button className={dark ? "active" : ""} title="Dark" onClick={() => setDark(true)}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
              </svg>
            </button>
          </div>
        </div>
      </aside>
      <main className="content" id="main">
        {view === "overview" && <Overview />}
        {view === "requests" && <Requests />}
        {view === "providers" && <Providers />}
        {view === "tokens" && <Tokens />}
        {view === "settings" && <Settings onLogout={onLogout} />}
      </main>
    </div>
  );
}

function App() {
  const [authed, setAuthed] = useState(null);

  useEffect(() => {
    api("/api/auth/check").then(() => setAuthed(true)).catch(() => setAuthed(false));
    setUnauthorizedHandler(() => setAuthed(false));
  }, []);

  async function logout() {
    await api("/api/auth/logout", { method: "POST" }).catch(() => {});
    setAuthed(false);
  }

  if (authed === null) return <div className="login-wrap"><div className="login-card"><h1>markovsrouter</h1><p className="login-sub">Loading…</p></div></div>;
  if (!authed) return <Login onLogin={() => setAuthed(true)} />;
  return <Shell onLogout={logout} />;
}

createRoot(document.getElementById("root")).render(<App />);
