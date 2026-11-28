import React, { useState, useEffect, useCallback, useMemo } from "react";
import { api, fmtNum, fmtMs, fmtDate } from "./api.js";
import { Icon } from "./icons.jsx";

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

function splinePath(pts) {
  const n = pts.length;
  if (n < 2) return n === 1 ? `M${pts[0][0]},${pts[0][1]}` : "";
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const dx = [];
  const m = [];
  const s = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(xs[i + 1] - xs[i]);
    s.push((ys[i + 1] - ys[i]) / (dx[i] || 1));
  }
  m[0] = s[0];
  m[n - 1] = s[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (s[i - 1] * s[i] <= 0) m[i] = 0;
    else {
      const w1 = 2 * dx[i] + dx[i - 1];
      const w2 = dx[i] + 2 * dx[i - 1];
      m[i] = (w1 + w2) / (w1 / s[i - 1] + w2 / s[i]);
    }
  }
  let d = `M${xs[0]},${ys[0]}`;
  for (let i = 0; i < n - 1; i++) {
    const t = (dx[i] || 1) / 3;
    d += ` C${xs[i] + t},${ys[i] + t * m[i]} ${xs[i + 1] - t},${ys[i + 1] - t * m[i + 1]} ${xs[i + 1]},${ys[i + 1]}`;
  }
  return d;
}

// Smooth gradient area spline chart with interactive crosshair tooltip
function LineChart({ series, labels, rawBuckets, height = 210 }) {
  const [hoverIdx, setHoverIdx] = useState(null);
  const W = 820;
  const H = height;
  const PADL = 44;
  const PADR = 14;
  const PADT = 14;
  const PADB = 24;
  const n = labels.length;
  if (!n) return <div className="chart-empty">No requests in this range</div>;

  const max = Math.max(...series.flatMap((s) => s.points), 1);
  const x = (i) => (n === 1 ? (PADL + W - PADR) / 2 : PADL + (i * (W - PADL - PADR)) / (n - 1));
  const y = (v) => H - PADB - (v / max) * (H - PADT - PADB);
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const step = Math.max(1, Math.ceil(n / 9));

  function onMove(e) {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * W;
    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i < n; i++) {
      const dist = Math.abs(x(i) - relX);
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
      }
    }
    setHoverIdx(best);
  }

  const tipLeftPct = hoverIdx !== null ? Math.min(86, Math.max(14, (x(hoverIdx) / W) * 100)) : 50;

  return (
    <div className="chart-wrap">
      {hoverIdx !== null && (
        <div className="chart-tooltip" style={{ left: `${tipLeftPct}%` }}>
          <div className="chart-tooltip-head">{rawBuckets?.[hoverIdx] || labels[hoverIdx]}</div>
          {series.map((s) => (
            <div className="chart-tooltip-row" key={s.name}>
              <span className="chart-tooltip-k">
                <span className="dot" style={{ width: 7, height: 7, borderRadius: "50%", background: s.color }} />
                {s.label}
              </span>
              <span className="chart-tooltip-v">{fmtNum(s.points[hoverIdx])}</span>
            </div>
          ))}
        </div>
      )}
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="chart-svg chart"
        role="img"
        onMouseMove={onMove}
        onMouseLeave={() => setHoverIdx(null)}
      >
        <defs>
          {series.map((s) => (
            <linearGradient key={s.name} id={`grad-${s.name}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={s.color} stopOpacity="0.42" />
              <stop offset="65%" stopColor={s.color} stopOpacity="0.12" />
              <stop offset="100%" stopColor={s.color} stopOpacity="0" />
            </linearGradient>
          ))}
        </defs>

        {ticks.map((f) => (
          <g key={f}>
            <line
              x1={PADL}
              x2={W - PADR}
              y1={y(max * f)}
              y2={y(max * f)}
              className="grid"
              strokeDasharray={f ? "3 4" : ""}
            />
            <text x={PADL - 8} y={y(max * f) + 4} textAnchor="end">
              {fmtNum(max * f)}
            </text>
          </g>
        ))}

        {hoverIdx !== null && (
          <line
            x1={x(hoverIdx)}
            x2={x(hoverIdx)}
            y1={PADT}
            y2={H - PADB}
            stroke="rgba(255,255,255,0.22)"
            strokeDasharray="3 3"
          />
        )}

        {series.map((s) => {
          const pts = s.points.map((v, i) => [x(i), y(v)]);
          const line = splinePath(pts);
          const firstX = pts[0][0];
          const lastX = pts[n - 1][0];
          const last = pts[n - 1];
          return (
            <g key={s.name}>
              {n > 1 && (
                <path d={`${line} L${lastX},${H - PADB} L${firstX},${H - PADB} Z`} fill={`url(#grad-${s.name})`} />
              )}
              <path
                d={line}
                fill="none"
                stroke={s.color}
                strokeWidth="2.5"
                strokeLinecap="round"
                style={s.glow ? { filter: `drop-shadow(0 0 6px ${s.glow})` } : undefined}
              />
              {last && s.points[n - 1] > 0 && hoverIdx === null && (
                <circle cx={last[0]} cy={last[1]} r="3.5" fill={s.color} stroke="var(--paper-raised)" strokeWidth="1.5" />
              )}
              {hoverIdx !== null && (
                <circle
                  cx={pts[hoverIdx][0]}
                  cy={pts[hoverIdx][1]}
                  r="4.5"
                  fill={s.color}
                  stroke="var(--paper-raised)"
                  strokeWidth="2"
                />
              )}
            </g>
          );
        })}

        {labels.map((l, i) =>
          i % step === 0 ? (
            <text key={i} x={x(i)} y={H - 5} textAnchor="middle">
              {l}
            </text>
          ) : null
        )}
      </svg>
    </div>
  );
}

// ref.html-inspired segmented vertical bars for token usage
function TokenBarsChart({ series, labels }) {
  const [hoverIdx, setHoverIdx] = useState(null);
  if (!series.length) return <div className="chart-empty">No token data in this range</div>;

  const totals = series.map((d) => (d.pt || 0) + (d.ct || 0));
  const max = Math.max(...totals, 1);
  const maxPx = 156;
  const axisStep = Math.max(1, Math.ceil(series.length / 8));

  return (
    <div className="chart-wrap">
      {hoverIdx !== null && series[hoverIdx] && (
        <div
          className="chart-tooltip"
          style={{
            left: `${Math.min(86, Math.max(14, ((hoverIdx + 0.5) / series.length) * 100))}%`,
          }}
        >
          <div className="chart-tooltip-head">{series[hoverIdx].b}</div>
          <div className="chart-tooltip-row">
            <span className="chart-tooltip-k">
              <span className="dot" style={{ width: 7, height: 7, borderRadius: "50%", background: "var(--c-blue)" }} />
              Prompt
            </span>
            <span className="chart-tooltip-v">{fmtNum(series[hoverIdx].pt)}</span>
          </div>
          <div className="chart-tooltip-row">
            <span className="chart-tooltip-k">
              <span className="dot" style={{ width: 7, height: 7, borderRadius: "50%", background: "var(--c-purple)" }} />
              Completion
            </span>
            <span className="chart-tooltip-v">{fmtNum(series[hoverIdx].ct)}</span>
          </div>
          <div className="chart-tooltip-row">
            <span className="chart-tooltip-k">
              <span className="dot" style={{ width: 7, height: 7, borderRadius: "50%", background: "var(--c-green)" }} />
              Cached
            </span>
            <span className="chart-tooltip-v">{fmtNum(series[hoverIdx].kt)}</span>
          </div>
        </div>
      )}

      <div className="vchart" onMouseLeave={() => setHoverIdx(null)}>
        {series.map((d, i) => {
          const uncachedPrompt = Math.max(0, (d.pt || 0) - (d.kt || 0));
          const cached = d.kt || 0;
          const completion = d.ct || 0;
          const segs = [
            { key: "ct", v: completion, color: "var(--c-purple)" },
            { key: "pt", v: uncachedPrompt, color: "var(--c-blue)" },
            { key: "kt", v: cached, color: "var(--c-green)" },
          ].filter((s) => s.v > 0);
          const totalH = Math.max(segs.length ? 6 : 0, Math.round(((d.pt + d.ct) / max) * maxPx));

          return (
            <div
              key={d.b + i}
              className="vbar-col"
              onMouseEnter={() => setHoverIdx(i)}
            >
              <div className="vbar-stack" style={{ animationDelay: `${Math.min(i * 30, 420)}ms` }}>
                {segs.map((s, si) => {
                  const segH = Math.max(3, Math.round((s.v / Math.max(d.pt + d.ct, 1)) * totalH));
                  let cls = "vseg ";
                  if (segs.length === 1) cls += "vseg-solo";
                  else if (si === 0) cls += "vseg-top";
                  else if (si === segs.length - 1) cls += "vseg-bot";
                  else cls += "vseg-mid";
                  return <div key={s.key} className={cls} style={{ height: `${segH}px`, background: s.color }} />;
                })}
              </div>
            </div>
          );
        })}
      </div>

      <div className="vbar-axis">
        {labels.map((l, i) => (
          <span key={i} style={{ opacity: i % axisStep === 0 || i === labels.length - 1 ? 1 : 0 }}>
            {l}
          </span>
        ))}
      </div>
    </div>
  );
}

const MODEL_COLORS = ["var(--c-blue)", "var(--c-purple)", "var(--c-teal)", "var(--c-amber)"];

// Stacked bar rows: usage by model with vivid palette
function StackedBars({ rows }) {
  if (!rows.length) return <div className="chart-empty">No model usage yet</div>;
  const max = Math.max(...rows.map((r) => r.total), 1);
  return (
    <div>
      {rows.map((r, idx) => (
        <div className="bar-row" key={r.label} title={r.title || r.label}>
          <span className="bar-model">
            <span className="bar-label" title={r.label}>
              {r.label}
            </span>
          </span>
          <span className="bar-track">
            {r.segs.map((s, i) =>
              s.v > 0 ? (
                <span
                  key={i}
                  className="bar-seg"
                  style={{
                    width: `${Math.max(2, (s.v / max) * 100)}%`,
                    background: s.color || MODEL_COLORS[idx % MODEL_COLORS.length],
                  }}
                />
              ) : null
            )}
          </span>
          <span className="bar-val">{fmtNum(r.total)}</span>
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

  const modelRows = data.by_model.map((m, idx) => {
    const uncached = Math.max(0, m.t - m.kt);
    return {
      provider: m.provider,
      label: `${m.provider}/${m.model}`,
      total: m.t,
      segs: [
        ...(uncached > 0 ? [{ v: uncached, color: MODEL_COLORS[idx % MODEL_COLORS.length] }] : []),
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
                    <span className="dot" style={{ background: "var(--c-blue)" }} />
                    Requests
                  </span>
                  <span className="legend-item">
                    <span className="dot" style={{ background: "var(--c-red)" }} />
                    Errors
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
            <LineChart
              labels={labels}
              rawBuckets={rawBuckets}
              series={[
                { name: "req", label: "Requests", color: "var(--c-blue)", glow: "rgba(37, 99, 235, 0.35)", points: data.series.map((s) => s.c) },
                { name: "err", label: "Errors", color: "var(--c-red)", glow: "rgba(224, 49, 49, 0.3)", points: data.series.map((s) => s.e) },
              ]}
            />
          ) : (
            <TokenBarsChart series={data.series} labels={labels} />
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
