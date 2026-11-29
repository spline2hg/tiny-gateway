import React, { useState, useEffect, useCallback, useMemo } from "react";
import { api, fmtNum, fmtMs, fmtDate } from "./api.js";
import { Icon } from "./icons.jsx";
import {
  ResponsiveContainer, ComposedChart, AreaChart, Area, BarChart, Bar, Line,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend, PieChart, Pie, Cell,
  RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis, Radar,
} from "recharts";

// ---------- shared UI ----------

function HeroHeader({ title, subtitle, actions, back, center }) {
  return (
    <header className={"hero-header" + (center ? " hero-center" : "")}>
      <div className="hero-title-wrap">
        {back}
        <h1 className="serif-title">{title}</h1>
        {subtitle && <p className="hero-sub">{subtitle}</p>}
      </div>
      {actions && <div className="hero-actions">{actions}</div>}
    </header>
  );
}

function StatPanel({ title, value, sub }) {
  return (
    <div className="stat">
      <div className="v">{value}</div>
      <div className="l">{title}</div>
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  );
}

function Seg({ options, value, onChange }) {
  return (
    <div className="seg">
      {options.map(([label, v]) => (
        <button key={String(v)} type="button" className={value === v ? "active" : ""} onClick={() => onChange(v)}>
          {label}
        </button>
      ))}
    </div>
  );
}

function Modal({ title, onClose, children }) {
  useEffect(() => {
    const h = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);
  return (
    <div className="modal-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <h3>{title}</h3>
        {children}
      </div>
    </div>
  );
}

// Simple vertical bars: ok requests with an error segment at the bottom (analytics reference style)
// ---------- recharts theme (muted telemetry palette, light) ----------
const THEME_EVENT = "tg-theme";

// Chart palette per theme. SVG attributes can't use CSS vars, so charts read this.
function palette(theme) {
  return theme === "dark"
    ? {
        grid: "#2f2f2f",
        axis: "#96948e",
        req: "#4d8df0",
        err: "#e26868",
        prompt: "#5b8adb",
        completion: "#9775fa",
        cached: "#55b384",
        latency: "#8aa3c4",
        amber: "#d9a13c",
        teal: "#52b3ae",
      }
    : {
        grid: "#e5e7eb",
        axis: "#6e7481",
        req: "#3b6fd8",
        err: "#c94a4a",
        prompt: "#4c78c8",
        completion: "#7c72b8",
        cached: "#4e9a78",
        latency: "#647b9c",
        amber: "#c4882b",
        teal: "#3f8f8b",
      };
}

// Current document theme ("light"|"dark"), re-rendering charts when toggled.
function useTheme() {
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme || "light");
  useEffect(() => {
    const h = () => setTheme(document.documentElement.dataset.theme || "light");
    window.addEventListener(THEME_EVENT, h);
    return () => window.removeEventListener(THEME_EVENT, h);
  }, []);
  return theme;
}

function ChartTip({ active, payload, label, fmt }) {
  if (!active || !payload || !payload.length) return null;
  return (
    <div className="chart-tip">
      <div className="chart-tip-head">{label}</div>
      {payload.map((p) => (
        <div className="chart-tip-row" key={p.dataKey}>
          <span className="chart-tip-k">
            <span className="dot" style={{ background: p.color || p.fill }} />
            {p.name}
          </span>
          <span className="chart-tip-v">{fmt ? fmt(p.value) : fmtNum(p.value)}</span>
        </div>
      ))}
    </div>
  );
}

// Requests over time: single ink line with a whisper area fill
function RequestsChart({ series, labels, height = 240 }) {
  const C = palette(useTheme());
  const axisTick = { fontSize: 11, fill: C.axis };
  const line = C.axis === "#96948e" ? "#d4d4d4" : "#2c3038"; // dark theme: light ink line
  const data = series.map((d, i) => ({ name: labels[i], req: d.c || 0 }));
  return (
    <ResponsiveContainer width="100%" height={height}>
      <ComposedChart data={data} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id="gReq" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={line} stopOpacity={0.14} />
            <stop offset="100%" stopColor={line} stopOpacity={0.01} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke={C.grid} vertical={false} />
        <XAxis dataKey="name" tick={axisTick} tickLine={false} axisLine={{ stroke: C.grid }} interval="preserveStartEnd" minTickGap={30} />
        <YAxis tick={axisTick} tickLine={false} axisLine={false} width={42} allowDecimals={false} />
        <Tooltip content={<ChartTip />} />
        <Area type="monotone" dataKey="req" name="Total Requests" stroke={line} strokeWidth={2} fill="url(#gReq)" />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

// Tokens over time: stacked bars (uncached prompt / completion / cached)
function TokensChart({ series, labels, height = 240 }) {
  const C = palette(useTheme());
  const axisTick = { fontSize: 11, fill: C.axis };
  const data = series.map((d, i) => ({
    name: labels[i],
    prompt: Math.max(0, (d.pt || 0) - (d.kt || 0)),
    completion: d.ct || 0,
    cached: d.kt || 0,
  }));
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid stroke={C.grid} vertical={false} />
        <XAxis dataKey="name" tick={axisTick} tickLine={false} axisLine={{ stroke: C.grid }} interval="preserveStartEnd" minTickGap={30} />
        <YAxis tick={axisTick} tickLine={false} axisLine={false} width={52} />
        <Tooltip content={<ChartTip />} />
        <Legend wrapperStyle={{ fontSize: 12, color: "#5b616e" }} iconSize={9} />
        <Bar dataKey="prompt" name="Prompt" stackId="t" fill={C.prompt} />
        <Bar dataKey="completion" name="Completion" stackId="t" fill={C.completion} />
        <Bar dataKey="cached" name="Cached" stackId="t" fill={C.cached} />
      </BarChart>
    </ResponsiveContainer>
  );
}

// Model usage meters: rank, name, cached/total metrics, rounded track (meter design)
function StackedBars({ rows }) {
  if (!rows.length) return <div className="chart-empty">No model usage yet</div>;
  const max = Math.max(...rows.map((r) => r.total), 1);
  return (
    <div className="meter-list">
      {rows.map((r, i) => (
        <div className="meter-row" key={r.label}>
          <div className="meter-top">
            <span className="meter-name">
              <span className="meter-rank">{i + 1}</span>
              <span className="meter-model-text" title={r.label}>
                <span className="meter-provider">{r.provider}/</span>
                {r.label.slice(r.label.indexOf("/") + 1)}
              </span>
            </span>
            <span className="meter-metrics">
              {r.cached > 0 && <span className="meter-meta">{fmtNum(r.cached)} cached</span>}
              <span className="meter-val">{fmtNum(r.total)}</span>
            </span>
          </div>
          <div className="meter-track">
            {r.segs.map((s, si) =>
              s.v > 0 ? (
                <span
                  key={si}
                  className="meter-seg"
                  style={{ width: `${Math.max(2, (s.v / max) * 100)}%`, background: s.color }}
                />
              ) : null
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

function Table({ head, rows, empty = "Nothing yet" }) {
  if (!rows.length) return <div className="chart-empty">{empty}</div>;
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={h || i}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>{rows}</tbody>
      </table>
    </div>
  );
}

function StatusBadge({ status }) {
  const ok = status >= 200 && status < 400;
  return <span className={"badge " + (ok ? "ok" : "err")}>{status || "ERR"}</span>;
}

function KV({ k, v, err }) {
  return (
    <div className="kv">
      <span className="k">{k}</span>
      <span className={"v" + (err ? " err-text" : "")}>{v}</span>
    </div>
  );
}

// ---------- Overview (activity) ----------

export function Overview({ notify }) {
  const [range, setRange] = useState(24);
  const [chartMode, setChartMode] = useState("requests");
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [spinning, setSpinning] = useState(false);

  const load = useCallback(
    async (manual = false) => {
      if (manual) setSpinning(true);
      try {
        setData(await api(`/api/admin/overview?range=${range}`));
        setErr("");
        if (manual) notify?.("Activity refreshed");
      } catch (e) {
        setErr(e.message);
      } finally {
        if (manual) setTimeout(() => setSpinning(false), 500);
      }
    },
    [range, notify]
  );

  useEffect(() => {
    load(false);
    const t = setInterval(() => load(false), 15000);
    return () => clearInterval(t);
  }, [load]);

  const headerActions = (
    <>
      <Seg
        options={[
          ["24h", 24],
          ["7d", 168],
          ["30d", 720],
        ]}
        value={range}
        onChange={setRange}
      />
      <button
        type="button"
        className={"icon-btn lg" + (spinning ? " spinning" : "")}
        title="Refresh metrics"
        aria-label="Refresh metrics"
        onClick={() => load(true)}
      >
        <Icon name="refresh" size={16} />
      </button>
    </>
  );

  if (err) {
    return (
      <div className="panel-body">
        <div className="page">
          <HeroHeader title="Gateway Activity" subtitle="Real-time telemetry & routing analytics" actions={headerActions} />
          <div className="card">
            <div className="form-error">{err}</div>
          </div>
        </div>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="panel-body">
        <div className="page">
          <HeroHeader title="Gateway Activity" subtitle="Real-time telemetry & routing analytics" actions={headerActions} />
          <div className="card">
            <span className="faint">Loading telemetry…</span>
          </div>
        </div>
      </div>
    );
  }

  const t = data.totals || {};
  const total = t.c || 0;
  const promptTok = t.pt || 0;
  const outTok = t.ct || 0;
  const cachedTok = t.kt || 0;
  const allTok = promptTok + outTok;
  const cacheRate = promptTok ? Math.round((cachedTok / promptTok) * 1000) / 10 : 0;
  const errCount = t.errs || 0;
  const errRate = total ? Math.round((errCount / total) * 1000) / 10 : 0;
  const labels = data.series.map((s) => (range <= 48 ? s.b.slice(11, 16) : s.b.slice(5)));
  const rawBuckets = data.series.map((s) => s.b.replace("T", " "));

  const modelRows = data.by_model.map((m) => {
    const uncached = Math.max(0, m.t - m.kt);
    return {
      provider: m.provider,
      label: `${m.provider}/${m.model}`,
      total: m.t,
      cached: m.kt,
      segs: [
        ...(uncached > 0 ? [{ v: uncached, color: "var(--c-blue)" }] : []),
        ...(m.kt > 0 ? [{ v: m.kt, color: "var(--c-green)" }] : []),
      ],
    };
  });

  return (
    <div className="panel-body">
      <div className="page">
        <HeroHeader
          title="Gateway Activity"
          subtitle="Independent telemetry panels across requests, token throughput, cache efficiency, and model latency."
          actions={headerActions}
        />

        {/* Independent floating KPI panels — NOT connected */}
        <div className="stat-grid">
          <StatPanel
            title="Requests"
            value={fmtNum(total)}
            sub={
              <>
                <span className={errCount ? "err-inline" : "ok-inline"}>{fmtNum(errCount)} errors</span>
                <span>· {errRate}% rate</span>
              </>
            }
          />
          <StatPanel
            title="Token volume"
            value={fmtNum(allTok)}
            sub={`${fmtNum(promptTok)} in · ${fmtNum(outTok)} out`}
          />
          <StatPanel
            title="Cache hit rate"
            value={`${cacheRate}%`}
            sub={`${fmtNum(cachedTok)} cached of ${fmtNum(promptTok)}`}
          />
          <StatPanel
            title="Avg latency"
            value={fmtMs(t.al)}
            sub={`TTFB ${fmtMs(t.at)}`}
          />
          {t.rt ? (
            <StatPanel title="Reasoning tokens" value={fmtNum(t.rt)} sub="thinking output" />
          ) : null}
        </div>

        {/* Main traffic & token throughput floating panel */}
        <div className="card">
          <div className="card-head">
            <div>
              <div className="card-title">{chartMode === "requests" ? "Request volume" : "Token throughput"}</div>
              <div className="card-sub">
                {chartMode === "requests"
                  ? `${fmtNum(total)} total requests over the last ${range === 24 ? "24 hours" : range === 168 ? "7 days" : "30 days"}`
                  : `${fmtNum(allTok)} total tokens · ${fmtNum(cachedTok)} cached`}
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
              {chartMode === "requests" ? (
                <span className="legend">
                  <span className="legend-item">
                    <span className="dot" style={{ background: "#2c3038" }} />
                    Total Requests
                  </span>
                </span>
              ) : (
                <span className="legend">
                  <span className="legend-item">
                    <span className="dot" style={{ background: "var(--c-blue)" }} />
                    Prompt
                  </span>
                  <span className="legend-item">
                    <span className="dot" style={{ background: "var(--c-purple)" }} />
                    Completion
                  </span>
                  <span className="legend-item">
                    <span className="dot" style={{ background: "var(--c-green)" }} />
                    Cached
                  </span>
                </span>
              )}
              <Seg
                options={[
                  ["Requests", "requests"],
                  ["Tokens", "tokens"],
                ]}
                value={chartMode}
                onChange={setChartMode}
              />
            </div>
          </div>

          {chartMode === "requests" ? (
            <RequestsChart series={data.series} labels={labels} />
          ) : (
            <TokensChart series={data.series} labels={labels} />
          )}
        </div>

        {/* Bottom unconnected floating panels */}
        <div className="two-col">
          <div className="card">
            <div className="card-head">
              <div>
                <div className="card-title">Usage by model</div>
                <div className="card-sub">Token share across active upstream models</div>
              </div>
              <span className="legend">
                <span className="legend-item">
                  <span className="dot" style={{ background: "var(--c-green)" }} />
                  Cached
                </span>
              </span>
            </div>
            <StackedBars rows={modelRows} />
          </div>

          <div className="card">
            <div className="card-head" style={{ marginBottom: 10 }}>
              <div>
                <div className="card-title">Model latency</div>
                <div className="card-sub">Average response time by model</div>
              </div>
            </div>
            {data.by_model.length === 0 ? (
              <div className="chart-empty">No model data yet</div>
            ) : (
              data.by_model.slice(0, 5).map((m, i) => (
                <div className="rank-row" key={m.provider + m.model + i}>
                  <span className="rank-n">{i + 1}</span>
                  <span className="rank-name mono">
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
                      {m.provider}/{m.model}
                    </span>
                  </span>
                  <span className="rank-meta">{fmtMs(m.l)}</span>
                  <span className="rank-val">{fmtNum(m.t)} tok</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------- Requests ----------

export function Requests({ notify }) {
  const [rows, setRows] = useState([]);
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(null);
  const [spinning, setSpinning] = useState(false);

  const load = useCallback(
    async (manual = false) => {
      if (manual) setSpinning(true);
      const d = await api(`/api/admin/requests?limit=120&filter=${filter}`).catch(() => ({ requests: [] }));
      setRows(d.requests || []);
      if (manual) {
        notify?.("Requests refreshed");
        setTimeout(() => setSpinning(false), 500);
      }
    },
    [filter, notify]
  );

  useEffect(() => {
    load(false);
    const t = setInterval(() => load(false), 10000);
    return () => clearInterval(t);
  }, [load]);

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) =>
      `${r.provider}/${r.model} ${r.token_name || ""} ${r.error || ""} ${r.status}`
        .toLowerCase()
        .includes(q)
    );
  }, [rows, query]);

  return (
    <div className="panel-body">
      <div className="page">
        <HeroHeader
          title="Requests"
          subtitle={`Showing ${filteredRows.length} recent gateway invocations · click any row for full trace`}
          actions={
            <>
              <div className="search-box">
                <Icon name="search" size={15} className="search-ic" />
                <input
                  placeholder="Filter model, key, error…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>
              <Seg
                options={[
                  ["All", "all"],
                  ["OK", "ok"],
                  ["Errors", "error"],
                ]}
                value={filter}
                onChange={setFilter}
              />
              <button
                type="button"
                className={"icon-btn lg" + (spinning ? " spinning" : "")}
                title="Refresh requests"
                aria-label="Refresh requests"
                onClick={() => load(true)}
              >
                <Icon name="refresh" size={16} />
              </button>
            </>
          }
        />

        <div className="card">
          <Table
            head={["Time", "Model", "Status", "Latency", "TTFB", "Tokens", "Cached", "Retries", "Error"]}
            empty={query ? "No requests match that filter" : "No requests logged yet"}
            rows={filteredRows.map((r) => (
              <React.Fragment key={r.id}>
                <tr
                  className={"data-row" + (open === r.id ? " row-open" : "")}
                  onClick={() => setOpen(open === r.id ? null : r.id)}
                >
                  <td className="nowrap">
                    <span className="cell-time">
                      <span className="chev">
                        <Icon name="chevron-right" size={13} />
                      </span>
                      <span>{fmtDate(r.ts)}</span>
                    </span>
                  </td>
                  <td className="mono nowrap">
                    <span className="cell-model">
                      <span>
                        {r.provider}/{r.model}
                      </span>
                      {r.streaming ? <span className="badge blue">SSE</span> : null}
                    </span>
                  </td>
                  <td>
                    <StatusBadge status={r.status} />
                  </td>
                  <td className="mono nowrap">{fmtMs(r.latency_ms)}</td>
                  <td className="mono faint nowrap">{fmtMs(r.ttfb_ms)}</td>
                  <td className="mono nowrap">
                    {r.prompt_tokens || r.completion_tokens
                      ? `${fmtNum(r.prompt_tokens || 0)} + ${fmtNum(r.completion_tokens || 0)}`
                      : "—"}
                  </td>
                  <td>{r.cached_tokens ? <span className="badge success">{fmtNum(r.cached_tokens)}</span> : "—"}</td>
                  <td>{r.retries ? <span className="badge warn">×{r.retries}</span> : "—"}</td>
                  <td className="faint small err-text" title={r.error || ""}>
                    {r.error || ""}
                  </td>
                </tr>
                {open === r.id && (
                  <tr className="expand-row">
                    <td colSpan={9}>
                      <div className="keys-panel">
                        <div className="kv-grid">
                          <KV k="Request ID" v={r.id} />
                          <KV k="Client token" v={r.token_name || "unnamed"} />
                          <KV k="Provider key" v={r.key_masked || "—"} />
                          <KV k="Status" v={r.status || "ERR"} />
                          <KV k="Latency" v={fmtMs(r.latency_ms)} />
                          <KV k="TTFB" v={fmtMs(r.ttfb_ms)} />
                          <KV k="Prompt tokens" v={r.prompt_tokens ?? "—"} />
                          <KV k="Completion tokens" v={r.completion_tokens ?? "—"} />
                          <KV k="Cached tokens" v={r.cached_tokens ?? "—"} />
                          <KV k="Reasoning tokens" v={r.reasoning_tokens ?? "—"} />
                          <KV k="Retries" v={r.retries ?? 0} />
                          <KV k="Stream" v={r.streaming ? "true" : "false"} />
                          <KV k="Error" v={r.error || "—"} err={!!r.error} />
                        </div>
                      </div>
                    </td>
                  </tr>
                )}
              </React.Fragment>
            ))}
          />
        </div>
      </div>
    </div>
  );
}

// ---------- Providers & Keys ----------

export function Providers({ notify, onChanged }) {
  const [providers, setProviders] = useState([]);
  const [catalog, setCatalog] = useState([]);
  const [detail, setDetail] = useState(null);
  const [keys, setKeys] = useState([]);
  const [models, setModels] = useState([]);
  const [modelSearch, setModelSearch] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [newKey, setNewKey] = useState({ label: "", key: "" });
  const [showNewKey, setShowNewKey] = useState(false);
  const [newModel, setNewModel] = useState("");
  const [msg, setMsg] = useState({ text: "", err: false });
  const [busy, setBusy] = useState(false);
  const [strategy, setStrategy] = useState("ordered");
  const [rrBatch, setRrBatch] = useState("1");

  const blank = { pick: "", slug: "", name: "", base_url: "", auth_scheme: "bearer" };
  const [form, setForm] = useState(blank);

  const flash = useCallback(
    (text, err = false) => {
      setMsg({ text, err });
      if (text) notify?.(text);
      if (!err && text) setTimeout(() => setMsg({ text: "", err: false }), 2500);
    },
    [notify]
  );

  const load = useCallback(async () => {
    const [p, c] = await Promise.all([
      api("/api/admin/providers").catch(() => ({ providers: [] })),
      api("/api/admin/catalog").catch(() => ({ providers: [] })),
    ]);
    setProviders(p.providers || []);
    setCatalog(c.providers || []);
  }, []);

  const loadDetail = useCallback(async (pid) => {
    const [k, m] = await Promise.all([
      api(`/api/admin/keys?provider_id=${pid}`).catch(() => ({ keys: [] })),
      api(`/api/admin/providers/${pid}/models`).catch(() => ({ models: [] })),
    ]);
    setKeys(k.keys || []);
    setModels(m.models || []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (detail) {
      loadDetail(detail.id);
      setModelSearch("");
      setStrategy(detail.key_strategy || "ordered");
      setRrBatch(String(detail.rr_batch || 1));
    }
  }, [detail, loadDetail]);

  async function act(fn, okMsg) {
    try {
      await fn();
      if (okMsg) flash(okMsg);
      await load();
      onChanged?.();
      if (detail) await loadDetail(detail.id);
    } catch (e) {
      flash(e.message, true);
    }
  }

  const existingSlugs = new Set(providers.map((p) => p.slug));
  const available = catalog.filter((c) => !existingSlugs.has(c.slug));
  const picked = catalog.find((c) => c.slug === form.pick);
  const isCustom = form.pick === "__custom__";

  async function submitProvider(e) {
    e?.preventDefault();
    const body = isCustom
      ? { slug: form.slug, name: form.name || form.slug, base_url: form.base_url, auth_scheme: form.auth_scheme }
      : { slug: form.pick, name: picked?.name, base_url: form.base_url, auth_scheme: form.auth_scheme };
    if (!body.slug || !body.base_url) {
      flash("Slug and base URL are required.", true);
      return;
    }
    try {
      await api("/api/admin/providers", { method: "POST", body });
      flash(`Added ${body.slug}`);
      await load();
      onChanged?.();
      setShowAdd(false);
      setForm(blank);
    } catch (err) {
      flash(err.message, true);
    }
  }

  async function addKey(e) {
    e?.preventDefault();
    if (!newKey.key.trim() || !detail) return;
    await act(
      () => api("/api/admin/keys", { method: "POST", body: { ...newKey, provider_id: detail.id } }),
      "Key added"
    );
    setNewKey({ label: "", key: "" });
  }

  async function addModel(e) {
    e?.preventDefault();
    const name = newModel.trim();
    if (!name || !detail) return;
    try {
      const d = await api(`/api/admin/providers/${detail.id}/models`, { method: "POST", body: { name } });
      setModels(d.models || []);
      setNewModel("");
      flash(`Added ${name}`);
    } catch (err) {
      flash(err.message, true);
    }
  }

  async function refreshModels() {
    if (!detail) return;
    setBusy(true);
    try {
      const d = await api(`/api/admin/providers/${detail.id}/models/refresh`, { method: "POST" });
      setModels(d.models || []);
      flash(`Fetched ${d.added ?? 0} models`);
    } catch (e) {
      flash(e.message, true);
    } finally {
      setBusy(false);
    }
  }

  async function saveStrategy(override) {
    if (!detail) return;
    const body = {
      key_strategy: override?.key_strategy ?? strategy,
      rr_batch: Math.max(1, parseInt(override?.rr_batch ?? rrBatch, 10) || 1),
    };
    if (body.key_strategy === (detail.key_strategy || "ordered") && body.rr_batch === (detail.rr_batch || 1)) return;
    try {
      await api(`/api/admin/providers/${detail.id}`, { method: "PATCH", body });
      setDetail({ ...detail, ...body });
      flash("Strategy saved");
    } catch (e) {
      flash(e.message, true);
    }
  }

  const filteredModels = useMemo(() => {
    const q = modelSearch.trim().toLowerCase();
    if (!q) return models;
    return models.filter((m) => m.name.toLowerCase().includes(q));
  }, [models, modelSearch]);

  if (detail) {
    return (
      <div className="panel-body">
        <div className="page">
          <HeroHeader
            back={
              <button
                type="button"
                className="hero-back"
                onClick={() => {
                  setDetail(null);
                  setMsg({ text: "", err: false });
                }}
              >
                <Icon name="arrow-left" size={15} />
                All providers
              </button>
            }
            title={detail.name || detail.slug}
            subtitle={
              <span className="mono">
                {detail.slug} · {detail.base_url} · {detail.auth_scheme}
              </span>
            }
            actions={msg.text ? <span className={"banner" + (msg.err ? " err" : "")}>{msg.text}</span> : null}
          />

          <div className="card">
            <div className="card-head">
              <div>
                <div className="card-title">Upstream API keys</div>
                <div className="card-sub">Automatic failover or round-robin rotation across enabled keys</div>
              </div>
              {keys.length > 1 && (
                <div className="strategy-row" style={{ marginBottom: 0 }}>
                  <select
                    value={strategy}
                    onChange={(e) => {
                      setStrategy(e.target.value);
                      saveStrategy({ key_strategy: e.target.value });
                    }}
                  >
                    <option value="ordered">Ordered failover</option>
                    <option value="round-robin">Round-robin</option>
                  </select>
                  {strategy === "round-robin" && (
                    <>
                      <input
                        type="number"
                        min="1"
                        max="10000"
                        value={rrBatch}
                        title="Requests per key before switching"
                        onChange={(e) => setRrBatch(e.target.value)}
                        onBlur={() => saveStrategy()}
                        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                      />
                      <span className="faint small">per key</span>
                    </>
                  )}
                </div>
              )}
            </div>

            <Table
              head={["Label", "Key", "Enabled", "Last used", "Last error", ""]}
              empty="No keys yet. Requests to this provider will fail until you add an upstream key."
              rows={keys.map((k) => (
                <tr key={k.id}>
                  <td>{k.label || <span className="faint">unlabeled</span>}</td>
                  <td className="mono faint">{k.masked}</td>
                  <td>
                    <label className="switch">
                      <input
                        type="checkbox"
                        checked={!!k.enabled}
                        onChange={(e) =>
                          act(() => api(`/api/admin/keys/${k.id}`, { method: "PATCH", body: { enabled: e.target.checked } }))
                        }
                      />
                      <span />
                    </label>
                  </td>
                  <td className="mono faint small nowrap">{fmtDate(k.last_used)}</td>
                  <td className="faint small err-text">{k.last_error || "—"}</td>
                  <td className="row-actions">
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => act(() => api(`/api/admin/keys/${k.id}`, { method: "DELETE" }), "Key deleted")}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            />

            <form className="form-row" onSubmit={addKey}>
              <input
                placeholder="Label (e.g. primary)"
                value={newKey.label}
                onChange={(e) => setNewKey({ ...newKey, label: e.target.value })}
              />
              <div className="input-icon-wrap" style={{ flex: 2, minWidth: 220 }}>
                <input
                  type={showNewKey ? "text" : "password"}
                  placeholder="Upstream API key"
                  value={newKey.key}
                  onChange={(e) => setNewKey({ ...newKey, key: e.target.value })}
                />
                <button
                  type="button"
                  className="input-eye"
                  aria-label={showNewKey ? "Hide key" : "Show key"}
                  onClick={() => setShowNewKey((s) => !s)}
                >
                  <Icon name={showNewKey ? "eye-off" : "eye"} size={15} />
                </button>
              </div>
              <button type="submit" className="btn btn-primary" disabled={!newKey.key.trim()}>
                Add key
              </button>
            </form>
          </div>

          <div className="card">
            <div className="card-head">
              <div>
                <div className="card-title">
                  Model allowlist
                  {models.length > 0 && <span className="badge neutral">{models.length}</span>}
                </div>
                <div className="card-sub">
                  {models.length === 0
                    ? "No models configured — all upstream models are currently allowed."
                    : "Only enabled models below can be requested through this provider."}
                </div>
              </div>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                {models.length > 5 && (
                  <div className="search-box">
                    <Icon name="search" size={14} className="search-ic" />
                    <input
                      placeholder="Filter models…"
                      value={modelSearch}
                      onChange={(e) => setModelSearch(e.target.value)}
                    />
                  </div>
                )}
                <button type="button" className="btn btn-secondary btn-sm" onClick={refreshModels} disabled={busy}>
                  <Icon name="refresh" size={14} />
                  {busy ? "Fetching…" : "Refresh from upstream"}
                </button>
              </div>
            </div>

            <form className="form-row" style={{ marginTop: 0, marginBottom: 14 }} onSubmit={addModel}>
              <input
                placeholder="Model ID (e.g. mistral-small-latest)"
                value={newModel}
                onChange={(e) => setNewModel(e.target.value)}
              />
              <button type="submit" className="btn btn-primary" disabled={!newModel.trim()}>
                Add model
              </button>
            </form>

            {models.length === 0 ? (
              <div className="chart-empty">No model restrictions configured.</div>
            ) : filteredModels.length === 0 ? (
              <div className="chart-empty">No models match "{modelSearch}"</div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Model</th>
                      <th>Enabled</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {filteredModels.map((m) => (
                      <tr key={m.id}>
                        <td className="mono">{m.name}</td>
                        <td>
                          <label className="switch">
                            <input
                              type="checkbox"
                              checked={!!m.enabled}
                              onChange={(e) =>
                                act(() =>
                                  api(`/api/admin/models/${m.id}`, { method: "PATCH", body: { enabled: e.target.checked } })
                                )
                              }
                            />
                            <span />
                          </label>
                        </td>
                        <td className="row-actions">
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => act(() => api(`/api/admin/models/${m.id}`, { method: "DELETE" }), "Model removed")}
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="panel-body">
      <div className="page">
        <HeroHeader
          title="Providers"
          subtitle="Configure upstream LLM providers, rotating API keys, and model allowlists."
          actions={
            <>
              {msg.text && <span className={"banner" + (msg.err ? " err" : "")}>{msg.text}</span>}
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setMsg({ text: "", err: false });
                  setForm({
                    ...blank,
                    pick: available[0]?.slug || "__custom__",
                    base_url: available[0]?.base_url || "",
                    auth_scheme: available[0]?.auth_scheme || "bearer",
                  });
                  setShowAdd(true);
                }}
              >
                <Icon name="plus" size={15} />
                Add provider
              </button>
            </>
          }
        />

        {showAdd && (
          <Modal title="Add provider" onClose={() => setShowAdd(false)}>
            <form onSubmit={submitProvider}>
              <div className="field">
                <label>Provider</label>
                <select
                  value={form.pick}
                  onChange={(e) => {
                    const pick = e.target.value;
                    const c = catalog.find((x) => x.slug === pick);
                    setForm({
                      ...form,
                      pick,
                      base_url: c?.base_url || "",
                      auth_scheme: c?.auth_scheme || "bearer",
                      slug: "",
                      name: "",
                    });
                  }}
                >
                  {available.map((c) => (
                    <option key={c.slug} value={c.slug}>
                      {c.name}
                    </option>
                  ))}
                  <option value="__custom__">Custom provider…</option>
                </select>
              </div>
              {isCustom && (
                <>
                  <div className="field">
                    <label>Slug</label>
                    <input
                      placeholder="my-provider"
                      value={form.slug}
                      onChange={(e) => setForm({ ...form, slug: e.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label>Display name</label>
                    <input
                      placeholder="My Provider"
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                    />
                  </div>
                </>
              )}
              <div className="field">
                <label>Base URL {isCustom ? "" : "(editable)"}</label>
                <input
                  className="mono"
                  value={form.base_url}
                  onChange={(e) => setForm({ ...form, base_url: e.target.value })}
                  placeholder="https://api.example.com/v1"
                />
              </div>
              <div className="field">
                <label>Auth scheme</label>
                <select
                  value={form.auth_scheme}
                  onChange={(e) => setForm({ ...form, auth_scheme: e.target.value })}
                >
                  <option value="bearer">Bearer (Authorization)</option>
                  <option value="x-api-key">x-api-key (Anthropic)</option>
                </select>
              </div>
              {msg.text && msg.err && <div className="form-error">{msg.text}</div>}
              <div className="modal-foot">
                <button type="button" className="btn btn-ghost" onClick={() => setShowAdd(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Add provider
                </button>
              </div>
            </form>
          </Modal>
        )}

        <div className="card">
          <Table
            head={["Provider", "Base URL", "Auth", "Keys", ""]}
            empty="No providers configured yet. Add one to start routing."
            rows={providers.map((p) => (
              <tr key={p.id} className="data-row" onClick={() => setDetail(p)}>
                <td>
                  <div>
                    <div style={{ fontWeight: 600 }}>{p.name || p.slug}</div>
                    <div className="mono faint" style={{ fontSize: 12 }}>
                      {p.slug}
                    </div>
                  </div>
                </td>
                <td className="mono faint">{p.base_url}</td>
                <td>
                  <span className="badge neutral">{p.auth_scheme}</span>
                </td>
                <td>
                  <span className={"badge " + (p.active_keys > 0 ? "ok" : "warn")}>
                    {p.active_keys}/{p.total_keys} active
                  </span>
                </td>
                <td className="row-actions" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setDetail(p)}
                  >
                    Manage
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() =>
                      confirm(`Delete ${p.slug}, its keys and models?`) &&
                      act(() => api(`/api/admin/providers/${p.id}`, { method: "DELETE" }), "Provider deleted")
                    }
                  >
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          />
        </div>
      </div>
    </div>
  );
}

// ---------- Tokens ----------

export function Tokens({ notify, onChanged }) {
  const [tokens, setTokens] = useState([]);
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState("");
  const [created, setCreated] = useState("");
  const [copiedId, setCopiedId] = useState(null);
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    const d = await api("/api/admin/tokens").catch(() => ({ tokens: [] }));
    setTokens(d.tokens || []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function act(fn, okMsg) {
    try {
      await fn();
      if (okMsg) {
        setMsg(okMsg);
        notify?.(okMsg);
        setTimeout(() => setMsg(""), 2500);
      }
      await load();
      onChanged?.();
    } catch (e) {
      setMsg(e.message);
    }
  }

  async function create(e) {
    e?.preventDefault();
    if (!name.trim()) return;
    try {
      const d = await api("/api/admin/tokens", { method: "POST", body: { name: name.trim() } });
      setCreated(d.token);
      setName("");
      setShowCreate(false);
      await load();
      onChanged?.();
      notify?.("API key created");
    } catch (err) {
      setMsg(err.message);
    }
  }

  function copyValue(val, id = "banner") {
    navigator.clipboard?.writeText(val).then(() => {
      setCopiedId(id);
      notify?.("Copied API key");
      setTimeout(() => setCopiedId(null), 1600);
    });
  }

  return (
    <div className="panel-body">
      <div className="page">
        <HeroHeader
          title="API keys"
          subtitle="Manage client bearer tokens accepted by /v1/chat/completions and /v1/models."
          actions={
            <>
              {msg && <span className="banner">{msg}</span>}
              <button type="button" className="btn btn-primary" onClick={() => setShowCreate(true)}>
                <Icon name="plus" size={15} />
                Create API key
              </button>
            </>
          }
        />

        {created && (
          <div className="token-new">
            <span className="badge ok">Created</span>
            <code>{created}</code>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => copyValue(created, "banner")}>
              <Icon name={copiedId === "banner" ? "check" : "copy"} size={14} />
              {copiedId === "banner" ? "Copied" : "Copy"}
            </button>
          </div>
        )}

        <div className="card">
          <Table
            head={["Name", "Token", "Created", "Last used", "Active", ""]}
            empty="No client API keys yet"
            rows={tokens.map((t) => (
              <tr key={t.id}>
                <td style={{ fontWeight: 500 }}>{t.name || <span className="faint">unnamed</span>}</td>
                <td className="mono">{t.token}</td>
                <td className="mono faint small nowrap">{fmtDate(t.created_at)}</td>
                <td className="mono faint small nowrap">{fmtDate(t.last_used)}</td>
                <td>
                  <label className="switch">
                    <input
                      type="checkbox"
                      checked={!!t.active}
                      onChange={(e) =>
                        act(() => api(`/api/admin/tokens/${t.id}`, { method: "PATCH", body: { active: e.target.checked } }))
                      }
                    />
                    <span />
                  </label>
                </td>
                <td className="row-actions">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => copyValue(t.token, t.id)}
                  >
                    <Icon name={copiedId === t.id ? "check" : "copy"} size={13} />
                    {copiedId === t.id ? "Copied" : "Copy"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() =>
                      confirm("Delete token?") &&
                      act(() => api(`/api/admin/tokens/${t.id}`, { method: "DELETE" }), "API key deleted")
                    }
                  >
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          />
        </div>

        {showCreate && (
          <Modal title="Create API key" onClose={() => setShowCreate(false)}>
            <form onSubmit={create}>
              <div className="field">
                <label>Key name</label>
                <input
                  autoFocus
                  placeholder="e.g. laptop, cursor-ide, production-app"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div className="modal-foot">
                <button type="button" className="btn btn-ghost" onClick={() => setShowCreate(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={!name.trim()}>
                  Create key
                </button>
              </div>
            </form>
          </Modal>
        )}
      </div>
    </div>
  );
}

// ---------- Settings ----------

export function About() {
  return (
    <div className="panel-body">
      <div className="page">
        <div className="about">
          <p className="about-lede">
            A self-hostable AI gateway. One OpenAI-compatible endpoint in front of every LLM provider
            you use.
          </p>
          <p>
            <strong>Model control.</strong> Request any model name you like. Each one is addressed as
            provider/model. (OpenRouter allows custom names only on enterprise accounts.)
          </p>
          <p>
            <strong>Key rotation.</strong> Every provider takes several keys, rotating with failover or
            round-robin. One dead key never stops your traffic. Cloudflare AI Gateway has no rotation.
          </p>
          <p>
            <strong>Agents can run it.</strong> The web UI and the admin API do the same things:
            providers, models, strategies, keys. An agent with the admin token can run the whole
            gateway.
          </p>
          <p>
            <strong>Observability.</strong> Every request is logged: status, latency, token counts,
            retries, and per-key health.
          </p>
        </div>
      </div>
    </div>
  );
}

export function Settings({ onLogout, notify }) {
  const [lang, setLang] = useState("curl");
  const [copied, setCopied] = useState("");
  const baseUrl = `${location.origin}/v1`;

  const snippets = {
    curl: `curl ${baseUrl}/chat/completions \\
  -H "Authorization: Bearer <router-token>" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "mistral/mistral-small-latest",
    "messages": [{"role": "user", "content": "Say OK"}],
    "stream": true
  }'`,
    python: `from openai import OpenAI

client = OpenAI(
    base_url="${baseUrl}",
    api_key="<router-token>",
)

resp = client.chat.completions.create(
    model="openai/gpt-4o-mini",
    messages=[{"role": "user", "content": "Say OK"}],
)
print(resp.choices[0].message.content)`,
    js: `import OpenAI from "openai";

const client = new OpenAI({
  baseURL: "${baseUrl}",
  apiKey: "<router-token>",
});

const resp = await client.chat.completions.create({
  model: "anthropic/claude-sonnet-4-5",
  messages: [{ role: "user", content: "Say OK" }],
});`,
  };

  function copyText(text, key) {
    navigator.clipboard?.writeText(text).then(() => {
      setCopied(key);
      notify?.("Copied to clipboard");
      setTimeout(() => setCopied(""), 1600);
    });
  }

  return (
    <div className="panel-body">
      <div className="page">
        <HeroHeader
          title="Settings"
          subtitle="OpenAI-compatible gateway endpoints, SDK snippets, and session controls."
          actions={
            <button type="button" className="btn btn-secondary" onClick={onLogout}>
              <Icon name="logout" size={15} />
              Sign out
            </button>
          }
        />

        <div className="card">
          <div className="card-head">
            <div>
              <div className="card-title">Gateway endpoint</div>
              <div className="card-sub">
                Always prefix model names with <span className="mono">provider/model</span> — there is no default provider.
              </div>
            </div>
          </div>
          <div className="endpoint-box">
            <span className="mono">{baseUrl}</span>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => copyText(baseUrl, "url")}>
              <Icon name={copied === "url" ? "check" : "copy"} size={14} />
              {copied === "url" ? "Copied" : "Copy base URL"}
            </button>
          </div>
        </div>

        <div className="card">
          <div className="card-head">
            <div>
              <div className="card-title">API quickstart</div>
              <div className="card-sub">Drop-in compatible with any OpenAI SDK client</div>
            </div>
            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
              <Seg
                options={[
                  ["cURL", "curl"],
                  ["Python", "python"],
                  ["JavaScript", "js"],
                ]}
                value={lang}
                onChange={setLang}
              />
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => copyText(snippets[lang], "snippet")}
              >
                <Icon name={copied === "snippet" ? "check" : "copy"} size={14} />
                {copied === "snippet" ? "Copied" : "Copy snippet"}
              </button>
            </div>
          </div>
          <pre className="code-block">{snippets[lang]}</pre>
        </div>
      </div>
    </div>
  );
}

// ---------- Analytics: advanced observability ----------

export function Analytics({ notify }) {
  const C = palette(useTheme());
  const axisTick = { fontSize: 11, fill: C.axis };
  const PIE_COLORS = [C.req, C.completion, C.cached, C.latency, C.amber, C.teal];
  const [range, setRange] = useState(24);
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    try {
      const d = await api(`/api/admin/overview?range=${range}`);
      setData(d);
      setErr("");
    } catch (e) {
      setErr(e.message);
    }
  }, [range]);

  useEffect(() => {
    load(false);
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, [load]);

  const labels = useMemo(
    () => (data ? data.series.map((s) => (range <= 48 ? s.b.slice(11, 16) : s.b.slice(5))) : []),
    [data, range]
  );

  // provider share (donut)
  const providerShare = useMemo(() => {
    if (!data) return [];
    const byProv = {};
    for (const m of data.by_model) byProv[m.provider] = (byProv[m.provider] || 0) + m.t;
    return Object.entries(byProv)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [data]);

  // model performance radar: top models, requests + latency normalized to 100
  const radarData = useMemo(() => {
    if (!data) return [];
    const models = data.by_model.slice(0, 5);
    const maxReq = Math.max(...models.map((m) => m.c), 1);
    const maxLat = Math.max(...models.map((m) => m.l || 0), 1);
    return models.map((m) => ({
      model: m.model.length > 14 ? m.model.slice(0, 13) + "…" : m.model,
      requests: Math.round((m.c / maxReq) * 100),
      latency: Math.round(((m.l || 0) / maxLat) * 100),
    }));
  }, [data]);

  // errors + latency by model
  // error/success rate over time (Error Analysis)
  const errorRateData = useMemo(() => {
    if (!data) return [];
    return data.series.map((d, i) => {
      const c = d.c || 0;
      const e = d.e || 0;
      const errorRate = c ? Math.round((e / c) * 1000) / 10 : 0;
      return { name: labels[i], errorRate, successRate: Math.round((100 - errorRate) * 10) / 10 };
    });
  }, [data, labels]);

  const modelBars = useMemo(() => {
    if (!data) return [];
    return data.by_model.slice(0, 8).map((m) => ({
      name: m.model.length > 18 ? m.model.slice(0, 17) + "…" : m.model,
      provider: m.provider,
      errors: m.e || 0,
      requests: m.c || 0,
      errRate: m.c ? Math.round((m.e / m.c) * 1000) / 10 : 0,
      latency: Math.round(m.l || 0),
    }));
  }, [data]);

  const topTokens = useMemo(
    () => (data ? data.top_tokens.map((t) => ({ name: t.name, tokens: t.t, requests: t.c })) : []),
    [data]
  );

  if (!data) {
    return (
      <div className="panel-body">
        <div className="page">
          <HeroHeader title="Analytics" subtitle="Advanced observability across requests, tokens, latency, and errors." />
          <div className="chart-empty">{err || "Loading analytics…"}</div>
        </div>
      </div>
    );
  }

  const t = data.totals;
  const errRate = t.c ? Math.round((t.errs / t.c) * 1000) / 10 : 0;
  const cacheRate = t.pt ? Math.round((t.kt / t.pt) * 1000) / 10 : 0;

  return (
    <div className="panel-body">
      <div className="page">
        <HeroHeader
          title="Analytics"
          subtitle="Advanced observability across requests, tokens, latency, and errors."
          actions={
            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
              <Seg
                options={[
                  ["24h", 24],
                  ["7d", 168],
                  ["30d", 720],
                ]}
                value={range}
                onChange={setRange}
              />
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => load(false).then?.(() => notify?.("Analytics refreshed"))}>
                <Icon name="refresh" size={14} />
                Refresh
              </button>
            </div>
          }
        />

        <div className="stat-grid">
          <StatPanel title="Requests" value={fmtNum(t.c)} sub={`${fmtNum(t.errs)} errors · ${errRate}% rate`} />
          <StatPanel title="Tokens" value={fmtNum(t.pt + t.ct)} sub={`${fmtNum(t.pt)} in · ${fmtNum(t.ct)} out`} />
          <StatPanel title="Cache hit" value={cacheRate + "%"} sub={`${fmtNum(t.kt)} cached of ${fmtNum(t.pt)}`} />
          <StatPanel title="Avg latency" value={fmtMs(t.al)} sub={`TTFB ${fmtMs(t.at)}`} />
          <StatPanel title="Reasoning tokens" value={fmtNum(t.rt)} sub="thinking output" />
        </div>

        <div className="card">
          <div className="card-head">
            <div>
              <div className="card-title">Traffic</div>
              <div className="card-sub">Total API requests over the selected range</div>
            </div>
          </div>
          <RequestsChart series={data.series} labels={labels} height={260} />
        </div>

        <div className="card">
          <div className="card-head">
            <div>
              <div className="card-title">Token composition</div>
              <div className="card-sub">Prompt, completion, and cached tokens over time</div>
            </div>
          </div>
          <TokensChart series={data.series} labels={labels} height={260} />
        </div>

        <div className="two-col">
          <div className="card">
            <div className="card-head">
              <div>
                <div className="card-title">Provider share</div>
                <div className="card-sub">Token volume by upstream provider</div>
              </div>
            </div>
            {providerShare.length ? (
              <ResponsiveContainer width="100%" height={240}>
                <PieChart>
                  <Tooltip content={<ChartTip />} />
                  <Legend wrapperStyle={{ fontSize: 12, color: "#5b616e" }} iconSize={9} />
                  <Pie data={providerShare} dataKey="value" nameKey="name" innerRadius={55} outerRadius={85} paddingAngle={2} strokeWidth={0}>
                    {providerShare.map((entry, i) => (
                      <Cell key={entry.name} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="chart-empty">No token data yet</div>
            )}
          </div>

          <div className="card">
            <div className="card-head">
              <div>
                <div className="card-title">Model performance</div>
                <div className="card-sub">Requests and latency, normalized to the busiest model</div>
              </div>
            </div>
            {radarData.length ? (
              <ResponsiveContainer width="100%" height={240}>
                <RadarChart data={radarData} outerRadius="75%">
                  <PolarGrid stroke={C.grid} />
                  <PolarAngleAxis dataKey="model" tick={{ fontSize: 10, fill: C.axis }} />
                  <PolarRadiusAxis tick={false} axisLine={false} />
                  <Tooltip content={<ChartTip />} />
                  <Legend wrapperStyle={{ fontSize: 12, color: "#5b616e" }} iconSize={9} />
                  <Radar name="Requests" dataKey="requests" stroke={C.req} fill={C.req} fillOpacity={0.18} />
                  <Radar name="Latency" dataKey="latency" stroke={C.amber} fill={C.amber} fillOpacity={0.12} />
                </RadarChart>
              </ResponsiveContainer>
            ) : (
              <div className="chart-empty">No model data yet</div>
            )}
          </div>
        </div>

        <div className="two-col">
          <div className="card">
          <div className="card-head">
            <div>
              <div className="card-title">Error Analysis</div>
              <div className="card-sub">Error rates and patterns over time</div>
            </div>
          </div>
          {errorRateData.length ? (
            <ResponsiveContainer width="100%" height={240}>
              <AreaChart data={errorRateData} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="gErrRate" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#c94a4a" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#c94a4a" stopOpacity={0.1} />
                  </linearGradient>
                  <linearGradient id="gOkRate" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#4e9a78" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#4e9a78" stopOpacity={0.1} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={C.grid} vertical={false} />
                <XAxis dataKey="name" tick={axisTick} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={30} />
                <YAxis
                  domain={[0, 100]}
                  tick={axisTick}
                  tickLine={false}
                  axisLine={false}
                  width={42}
                  tickFormatter={(v) => `${v}%`}
                />
                <Tooltip content={<ChartTip fmt={(v) => v + "%"} />} />
                <Legend iconType="circle" iconSize={9} wrapperStyle={{ fontSize: 12, color: "#5b616e" }} />
                <Area type="monotone" dataKey="errorRate" name="errorRate" stroke="#c94a4a" fillOpacity={0.8} fill="url(#gErrRate)" />
                <Area type="monotone" dataKey="successRate" name="successRate" stroke="#4e9a78" fillOpacity={0.8} fill="url(#gOkRate)" />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <div className="chart-empty">No error data yet</div>
          )}
          </div>

          <div className="card">
            <div className="card-head">
              <div>
                <div className="card-title">Latency by model</div>
                <div className="card-sub">Average response time per model</div>
              </div>
            </div>
            {modelBars.length ? (
              <ResponsiveContainer width="100%" height={Math.max(160, modelBars.length * 34)}>
                <BarChart data={modelBars} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }}>
                  <CartesianGrid stroke={C.grid} horizontal={false} />
                  <XAxis type="number" tick={axisTick} tickLine={false} axisLine={false} tickFormatter={(v) => fmtMs(v)} />
                  <YAxis type="category" dataKey="name" tick={{ fontSize: 10, fill: C.axis }} tickLine={false} axisLine={false} width={130} />
                  <Tooltip content={<ChartTip fmt={fmtMs} />} />
                  <Bar dataKey="latency" name="Avg latency" fill={C.latency} radius={[0, 4, 4, 0]} barSize={16} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="chart-empty">No latency data yet</div>
            )}
          </div>
        </div>

        <div className="card">
          <div className="card-head">
            <div>
              <div className="card-title">Top API keys</div>
              <div className="card-sub">Token volume by client key in this range</div>
            </div>
          </div>
          {topTokens.length ? (
            <ResponsiveContainer width="100%" height={Math.max(140, topTokens.length * 38)}>
              <BarChart data={topTokens} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }}>
                <CartesianGrid stroke={C.grid} horizontal={false} />
                <XAxis type="number" tick={axisTick} tickLine={false} axisLine={false} />
                <YAxis type="category" dataKey="name" tick={{ fontSize: 11, fill: C.axis }} tickLine={false} axisLine={false} width={140} />
                <Tooltip content={<ChartTip />} />
                <Bar dataKey="tokens" name="Tokens" fill={C.completion} radius={[0, 4, 4, 0]} barSize={18} />
                <Bar dataKey="requests" name="Requests" fill={C.req} radius={[0, 4, 4, 0]} barSize={18} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="chart-empty">No API key usage yet</div>
          )}
        </div>
      </div>
    </div>
  );
}
