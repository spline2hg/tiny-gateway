import React, { useState, useEffect, useCallback } from "react";
import { createRoot } from "react-dom/client";
import { api, setUnauthorizedHandler } from "./api.js";
import { Overview, Requests, Providers, Tokens, Settings, About, Analytics } from "./pages.jsx";
import { BrandLogo, Icon } from "./icons.jsx";
import "./styles.css";

function Login({ onLogin }) {
  const [secret, setSecret] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/api/auth/login", { method: "POST", body: { token: secret } });
      onLogin();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-wrap">
      <form className="login-card" onSubmit={submit}>
        <div className="login-brand-row">
          <BrandLogo size={46} />
          <h1>tiny-gateway</h1>
        </div>
        <p className="login-sub">Enter your admin secret to access the gateway control plane.</p>
        <div className="input-icon-wrap">
          <input
            type={show ? "text" : "password"}
            autoFocus
            placeholder="Admin secret"
            value={secret}
            onChange={(e) => setSecret(e.target.value)}
          />
          <button
            type="button"
            className="input-eye"
            aria-label={show ? "Hide secret" : "Show secret"}
            onClick={() => setShow((s) => !s)}
          >
            <Icon name={show ? "eye-off" : "eye"} size={16} />
          </button>
        </div>
        {error && <div className="form-error">{error}</div>}
        <button className="btn btn-primary btn-block" disabled={busy || !secret}>
          {busy ? "Checking…" : "Unlock dashboard"}
        </button>
      </form>
    </div>
  );
}

const NAV = [
  { id: "overview", label: "Activity", icon: "M3 13h4v8H3zM10 3h4v18h-4zM17 9h4v12h-4z" },
  { id: "requests", label: "Requests", icon: "M4 6h16M4 12h16M4 18h10" },
  { id: "providers", label: "Providers", icon: "M4 7h16v12H4zM8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" },
  { id: "analytics", label: "Analytics", icon: "" },
  { id: "tokens", label: "API keys", icon: "M15 7a4 4 0 1 1-3.5 5.8L7 14l-2 2-2-1v-3l8.2-3.5A4 4 0 0 1 15 7z" },
  { id: "settings", label: "Settings", icon: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9v.1a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" },
  { id: "about", label: "About", icon: "" },
];

function Shell({ onLogout }) {
  const [theme, setTheme] = useState(() => localStorage.getItem("tg:theme") || "light");

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("tg:theme", theme);
    window.dispatchEvent(new CustomEvent("tg-theme"));
  }, [theme]);
  const [view, setView] = useState("overview");
  const [toastMsg, setToastMsg] = useState("");

  const notify = useCallback((msg) => {
    setToastMsg(msg);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const t = setTimeout(() => setToastMsg(""), 2400);
    return () => clearTimeout(t);
  }, [toastMsg]);

  return (
    <div className="app">
      <a className="skip-link" href="#main">Skip to content</a>

      <header className="top">
        <div className="brand">
          <BrandLogo size={42} />
          <div>
            <h1>tiny-gateway</h1>
            <p className="sub">llm gateway control plane</p>
          </div>
        </div>
        <nav className="top-nav" aria-label="Main">
          {NAV.map((n) => (
            <button
              key={n.id}
              type="button"
              className={"nav-pill" + (view === n.id ? " active" : "")}
              aria-current={view === n.id ? "page" : undefined}
              onClick={() => setView(n.id)}
            >
              {n.label}
            </button>
          ))}        </nav>
        <div className="top-actions">
          <button
            type="button"
            className="btn ghost icon-only"
            title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
          >
            <Icon name={theme === "dark" ? "sun" : "moon"} size={16} />
          </button>
        </div>
      </header>

      <main className="wrap" id="main">
        {view === "overview" && <Overview notify={notify} />}
        {view === "requests" && <Requests notify={notify} />}
        {view === "providers" && <Providers notify={notify} />}
        {view === "analytics" && <Analytics notify={notify} />}
        {view === "tokens" && <Tokens notify={notify} />}
        {view === "settings" && <Settings onLogout={onLogout} notify={notify} />}
        {view === "about" && <About />}
      </main>

      {toastMsg && <div className="toast" role="status">{toastMsg}</div>}
    </div>
  );
}

function PickId({ onDone }) {
  const [id, setId] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/api/auth/user", { method: "POST", body: { id: id.trim() } });
      onDone();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-wrap">
      <form className="login-card" onSubmit={submit}>
        <div className="login-brand-row">
          <BrandLogo size={46} />
          <h1>tiny-gateway</h1>
        </div>
        <p className="login-sub">Pick your id. Your providers, keys and logs stay under it.</p>
        <input
          autoFocus
          placeholder="your id, e.g. markov"
          value={id}
          onChange={(e) => setId(e.target.value)}
        />
        {error && <div className="form-error">{error}</div>}
        <button className="btn btn-primary btn-block" disabled={busy || id.trim().length < 2}>
          {busy ? "Setting up…" : "Continue"}
        </button>
      </form>
    </div>
  );
}

function App() {
  const [auth, setAuth] = useState(null); // { mode: "single"|"multi", authed: boolean }

  const check = useCallback(() => {
    fetch("/api/auth/check")
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        setAuth({ mode: j.mode || "single", authed: r.ok });
      })
      .catch(() => setAuth({ mode: "single", authed: false }));
  }, []);

  useEffect(() => {
    check();
    setUnauthorizedHandler(check);
  }, [check]);

  async function logout() {
    await api("/api/auth/logout", { method: "POST" }).catch(() => {});
    check();
  }

  if (auth === null) {
    return (
      <div className="login-wrap">
        <div className="login-card">
          <div className="login-brand-row">
            <BrandLogo size={42} />
            <h1>tiny-gateway</h1>
          </div>
          <p className="login-sub">Loading workspace…</p>
        </div>
      </div>
    );
  }
  if (!auth.authed) {
    return auth.mode === "multi" ? <PickId onDone={check} /> : <Login onLogin={check} />;
  }
  return <Shell onLogout={logout} />;
}

createRoot(document.getElementById("root")).render(<App />);
