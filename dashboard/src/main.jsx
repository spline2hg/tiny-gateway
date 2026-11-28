import React, { useState, useEffect, useCallback } from "react";
import { createRoot } from "react-dom/client";
import { api, setUnauthorizedHandler } from "./api.js";
import { Overview, Requests, Providers, Tokens, Settings } from "./pages.jsx";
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
          <BrandLogo size={36} />
          <h1>markovsrouter</h1>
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
  { id: "tokens", label: "API keys", icon: "M15 7a4 4 0 1 1-3.5 5.8L7 14l-2 2-2-1v-3l8.2-3.5A4 4 0 0 1 15 7z" },
  { id: "settings", label: "Settings", icon: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9v.1a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" },
];

function Shell({ onLogout }) {
  const [view, setView] = useState("overview");
  const [collapsed, setCollapsed] = useState(false);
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
    <div className={"app" + (collapsed ? " collapsed" : "")}>
      <a className="skip-link" href="#main">Skip to content</a>

      <aside className="sidebar">
        <div className="sb-top">
          <button type="button" className="brand" onClick={() => setView("overview")}>
            <BrandLogo size={28} />
            <span className="brand-name">markovsrouter</span>
          </button>
          <button
            type="button"
            className="icon-btn"
            title="Collapse sidebar"
            aria-label="Collapse sidebar"
            onClick={() => setCollapsed(true)}
          >
            <Icon name="sidebar" size={16} />
          </button>
        </div>

        <nav aria-label="Main">
          <div className="nav-group-label">Gateway</div>
          {NAV.map((n) => (
            <button
              key={n.id}
              type="button"
              className={"nav-item" + (view === n.id ? " active" : "")}
              aria-current={view === n.id ? "page" : undefined}
              onClick={() => setView(n.id)}
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d={n.icon} />
              </svg>
              <span>{n.label}</span>
            </button>
          ))}
        </nav>

        <div className="sidebar-foot">
          <button type="button" className="sb-signout" onClick={onLogout}>
            <span>Sign out</span>
            <Icon name="logout" size={14} />
          </button>
        </div>
      </aside>

      {collapsed && (
        <button
          type="button"
          className="fab-expand"
          title="Expand sidebar"
          aria-label="Expand sidebar"
          onClick={() => setCollapsed(false)}
        >
          <Icon name="sidebar" size={17} />
        </button>
      )}

      <main className="main-panel" id="main">
        {view === "overview" && <Overview notify={notify} />}
        {view === "requests" && <Requests notify={notify} />}
        {view === "providers" && <Providers notify={notify} />}
        {view === "tokens" && <Tokens notify={notify} />}
        {view === "settings" && <Settings onLogout={onLogout} notify={notify} />}
      </main>

      {toastMsg && <div className="toast" role="status">{toastMsg}</div>}
    </div>
  );
}

function App() {
  const [authed, setAuthed] = useState(null);

  useEffect(() => {
    document.documentElement.dataset.theme = "dark";
    api("/api/auth/check").then(() => setAuthed(true)).catch(() => setAuthed(false));
    setUnauthorizedHandler(() => setAuthed(false));
  }, []);

  async function logout() {
    await api("/api/auth/logout", { method: "POST" }).catch(() => {});
    setAuthed(false);
  }

  if (authed === null) {
    return (
      <div className="login-wrap">
        <div className="login-card">
          <div className="login-brand-row">
            <BrandLogo size={34} />
            <h1>markovsrouter</h1>
          </div>
          <p className="login-sub">Loading workspace…</p>
        </div>
      </div>
    );
  }
  if (!authed) return <Login onLogin={() => setAuthed(true)} />;
  return <Shell onLogout={logout} />;
}

createRoot(document.getElementById("root")).render(<App />);
