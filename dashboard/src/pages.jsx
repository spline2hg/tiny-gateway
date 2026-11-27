import React, { useState, useEffect, useCallback } from "react";
import { api, fmtNum, fmtMs, fmtDate } from "./api.js";

// ---------- shared UI ----------

function StatCard({ title, value, sub }) {
  return (
    <div className="card stat">
      <div className="stat-title">{title}</div>
      <div className="stat-value">{value}</div>
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  );
}

function Seg({ options, value, onChange }) {
  return (
    <div className="seg">
      {options.map(([label, v]) => (
        <button key={String(v)} className={value === v ? "active" : ""} onClick={() => onChange(v)}>{label}</button>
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

// Multi-series line chart with area fill
function LineChart({ series, labels, height = 180 }) {
  const W = 760, H = height, PADL = 38, PADR = 8, PADT = 8, PADB = 20;
  const n = labels.length;
  if (!n) return <div className="chart-empty">No requests in this range</div>;
  const max = Math.max(...series.flatMap((s) => s.points), 1);
  const x = (i) => PADL + (i * (W - PADL - PADR)) / Math.max(n - 1, 1);
  const y = (v) => H - PADB - (v / max) * (H - PADT - PADB);
  const ticks = [0, 0.5, 1];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart-svg chart">
      {ticks.map((f) => (
        <g key={f}>
          <line x1={PADL} x2={W - PADR} y1={y(max * f)} y2={y(max * f)} className="grid" strokeDasharray={f ? "3 3" : ""} />
          <text x={PADL - 6} y={y(max * f) + 3.5} textAnchor="end">{fmtNum(max * f)}</text>
        </g>
      ))}
      {series.map((s) => (
        <g key={s.name}>
          <polygon
            points={`${PADL},${H - PADB} ` + s.points.map((v, i) => `${x(i)},${y(v)}`).join(" ") + ` ${x(n - 1)},${H - PADB}`}
            fill={s.color} opacity={s.fillOpacity ?? 0.1} />
          <polyline points={s.points.map((v, i) => `${x(i)},${y(v)}`).join(" ")} fill="none" stroke={s.color} strokeWidth="1.75" />
        </g>
      ))}
      {labels.map((l, i) =>
        i % Math.ceil(n / 9) === 0 ? <text key={i} x={x(i)} y={H - 5} textAnchor="middle">{l}</text> : null
      )}
    </svg>
  );
}

// Stacked bar rows: usage by model
function StackedBars({ rows }) {
  if (!rows.length) return <div className="chart-empty">No usage yet</div>;
  const max = Math.max(...rows.map((r) => r.total), 1);
  return (
    <div>
      {rows.map((r) => (
        <div className="bar-row" key={r.label} title={r.title || r.label}>
          <span className="bar-label" title={r.label}>{r.label}</span>
          <span className="bar-track">
            {r.segs.map((s, i) => (
              s.v > 0 && <span key={i} className="bar-seg" style={{ width: `${(s.v / max) * 100}%`, background: s.color }} />
            ))}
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
        <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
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

export function Overview() {
  const [range, setRange] = useState(24);
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    try { setData(await api(`/api/admin/overview?range=${range}`)); setErr(""); }
    catch (e) { setErr(e.message); }
  }, [range]);

  useEffect(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t); }, [load]);

  if (err) return <div className="page"><div className="form-error">{err}</div></div>;
  if (!data) return <div className="page"><span className="faint">Loading…</span></div>;

  const t = data.totals || {};
  const total = t.c || 0;
  const promptTok = t.pt || 0, outTok = t.ct || 0, cachedTok = t.kt || 0;
  const allTok = promptTok + outTok;
  const cacheRate = promptTok ? Math.round((cachedTok / promptTok) * 1000) / 10 : 0;
  const errRate = total ? Math.round(((t.errs || 0) / total) * 1000) / 10 : 0;
  const labels = data.series.map((s) => (range <= 48 ? s.b.slice(11, 16) : s.b.slice(5)));

  const modelRows = data.by_model.map((m) => ({
    label: `${m.provider}/${m.model}`,
    total: m.t,
    segs: [
      { v: (m.t - m.kt) || m.t, color: "var(--blue-bar)" },
      ...(m.kt ? [{ v: m.kt, color: "var(--blue-cache)" }] : []),
    ],
  }));

  return (
    <div className="page">
      <div className="page-head">
        <h2>Activity</h2>
        <Seg options={[["24h", 24], ["7d", 168], ["30d", 720]]} value={range} onChange={setRange} />
      </div>

      <div className="stat-grid">
        <StatCard title="Requests" value={fmtNum(total)} sub={`${fmtNum(t.errs || 0)} errors · ${errRate}%`} />
        <StatCard title="Token volume" value={fmtNum(allTok)} sub={`${fmtNum(promptTok)} in · ${fmtNum(outTok)} out`} />
        <StatCard title="Cache hit rate" value={cacheRate + "%"} sub={`${fmtNum(cachedTok)} cached of ${fmtNum(promptTok)}`} />
        <StatCard title="Avg latency" value={fmtMs(t.al)} sub={`TTFB ${fmtMs(t.at)}`} />
        {t.rt ? <StatCard title="Reasoning tokens" value={fmtNum(t.rt)} sub="thinking output" /> : null}
      </div>

      <div className="card">
        <div className="card-title">
          Request volume
          <span className="legend">
            <span className="legend-item"><span className="dot" style={{ background: "var(--blue-bar)" }} />requests</span>
            <span className="legend-item"><span className="dot" style={{ background: "var(--red-bar)" }} />errors</span>
          </span>
        </div>
        <LineChart
          labels={labels}
          series={[
            { name: "req", color: "var(--blue-bar)", points: data.series.map((s) => s.c) },
            { name: "err", color: "var(--red-bar)", points: data.series.map((s) => s.e) },
          ]} />
      </div>

      <div className="two-col">
        <div className="card">
          <div className="card-title">
            Usage by model
            <span className="legend">
              <span className="legend-item"><span className="dot" style={{ background: "var(--blue-bar)" }} />prompt</span>
              <span className="legend-item"><span className="dot" style={{ background: "var(--blue-cache)" }} />cached</span>
            </span>
          </div>
          <StackedBars rows={modelRows} />
        </div>
        <div className="card">
          <div className="card-title">Top API keys</div>
          {(data.top_tokens || []).length === 0 && <div className="chart-empty">No usage yet</div>}
          {(data.top_tokens || []).map((tk, i) => (
            <div className="rank-row" key={tk.name + i}>
              <span className="rank-n">{i + 1}</span>
              <span className="rank-name">{tk.name}</span>
              <span className="rank-meta">{fmtNum(tk.c)} req</span>
              <span className="rank-val">{fmtNum(tk.t)} tok</span>
            </div>
          ))}
          <div className="card-title" style={{ marginTop: 18 }}>Models</div>
          {data.by_model.slice(0, 5).map((m, i) => (
            <div className="rank-row" key={m.model + i}>
              <span className="rank-n">{i + 1}</span>
              <span className="rank-name mono">{m.provider}/{m.model}</span>
              <span className="rank-meta">{fmtMs(m.l)} avg</span>
              <span className="rank-val">{fmtNum(m.t)} tok</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ---------- Requests ----------

export function Requests() {
  const [rows, setRows] = useState([]);
  const [filter, setFilter] = useState("all");
  const [open, setOpen] = useState(null);

  const load = useCallback(async () => {
    const d = await api(`/api/admin/requests?limit=100&filter=${filter}`).catch(() => ({ requests: [] }));
    setRows(d.requests || []);
  }, [filter]);

  useEffect(() => { load(); const t = setInterval(load, 10000); return () => clearInterval(t); }, [load]);

  return (
    <div className="page">
      <div className="page-head">
        <h2>Requests</h2>
        <Seg options={[["All", "all"], ["OK", "ok"], ["Errors", "error"]]} value={filter} onChange={setFilter} />
      </div>
      <div className="card">
        <Table head={["Time", "Model", "Status", "Latency", "TTFB", "Tokens", "Cached", "Retries", "Error"]}
          empty="No requests"
          rows={rows.map((r) => (
            <React.Fragment key={r.id}>
              <tr className={"data-row" + (open === r.id ? " row-open" : "")} onClick={() => setOpen(open === r.id ? null : r.id)}>
                <td className="faint small">
                  <span className="chev"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M9 18l6-6-6-6" /></svg></span>
                  {fmtDate(r.ts)}
                </td>
                <td className="mono">{r.provider}/{r.model}</td>
                <td><StatusBadge status={r.status} /></td>
                <td>{fmtMs(r.latency_ms)}</td>
                <td>{fmtMs(r.ttfb_ms)}</td>
                <td>{(r.prompt_tokens || r.completion_tokens) ? `${r.prompt_tokens || 0}+${r.completion_tokens || 0}` : "—"}</td>
                <td>{r.cached_tokens ? <span className="badge success">{fmtNum(r.cached_tokens)}</span> : "—"}</td>
                <td>{r.retries ? <span className="badge warn">×{r.retries}</span> : "—"}</td>
                <td className="faint small err-text">{r.error || ""}</td>
              </tr>
              {open === r.id && (
                <tr className="expand-row">
                  <td colSpan={9}>
                    <div className="keys-panel">
                      <div className="kv-grid">
                        <KV k="Request ID" v={r.id} />
                        <KV k="Client token" v={r.token_name || "unnamed"} />
                        <KV k="Key" v={r.key_masked || "—"} />
                        <KV k="Status" v={r.status || "ERR"} />
                        <KV k="Latency" v={fmtMs(r.latency_ms)} />
                        <KV k="TTFB" v={fmtMs(r.ttfb_ms)} />
                        <KV k="Prompt tokens" v={r.prompt_tokens ?? "—"} />
                        <KV k="Completion tokens" v={r.completion_tokens ?? "—"} />
                        <KV k="Cached tokens" v={r.cached_tokens ?? "—"} />
                        <KV k="Reasoning tokens" v={r.reasoning_tokens ?? "—"} />
                        <KV k="Retries" v={r.retries ?? 0} />
                        <KV k="Stream" v={r.streaming ? "true" : "false"} />
                        <KV k="Error" v={r.error || "—"} err />
                      </div>
                    </div>
                  </td>
                </tr>
              )}
            </React.Fragment>
          ))} />
      </div>
    </div>
  );
}

// ---------- Providers & Keys ----------

export function Providers() {
  const [providers, setProviders] = useState([]);
  const [catalog, setCatalog] = useState([]);
  const [detail, setDetail] = useState(null);
  const [keys, setKeys] = useState([]);
  const [models, setModels] = useState([]);
  const [showAdd, setShowAdd] = useState(false);
  const [newKey, setNewKey] = useState({ label: "", key: "" });
  const [newModel, setNewModel] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [strategy, setStrategy] = useState("ordered");
  const [rrBatch, setRrBatch] = useState("1");

  // add-provider modal state
  const blank = { pick: "", slug: "", name: "", base_url: "", auth_scheme: "bearer" };
  const [form, setForm] = useState(blank);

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

  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (detail) loadDetail(detail.id); }, [detail, loadDetail]);
  useEffect(() => {
    if (detail) {
      setStrategy(detail.key_strategy || "ordered");
      setRrBatch(String(detail.rr_batch || 1));
    }
  }, [detail]);

  async function act(fn, okMsg) {
    try {
      await fn();
      setMsg(okMsg || ""); setTimeout(() => setMsg(""), 2500);
      await load();
      if (detail) await loadDetail(detail.id);
    } catch (e) { setMsg(e.message); }
  }

  const existingSlugs = new Set(providers.map((p) => p.slug));
  const available = catalog.filter((c) => !existingSlugs.has(c.slug));
  const picked = catalog.find((c) => c.slug === form.pick);
  const isCustom = form.pick === "__custom__";

  async function submitProvider() {
    const body = isCustom
      ? { slug: form.slug, name: form.name || form.slug, base_url: form.base_url, auth_scheme: form.auth_scheme }
      : { slug: form.pick, name: picked?.name, base_url: form.base_url, auth_scheme: form.auth_scheme };
    if (!body.slug || !body.base_url) { setMsg("Slug and base URL are required."); return; }
    await act(() => api("/api/admin/providers", { method: "POST", body }), `Added ${body.slug}`);
    setShowAdd(false); setForm(blank);
  }

  async function addModel() {
    const name = newModel.trim();
    if (!name || !detail) return;
    try {
      const d = await api(`/api/admin/providers/${detail.id}/models`, { method: "POST", body: { name } });
      setModels(d.models || []);
      setNewModel("");
    } catch (e) { setMsg(e.message); }
  }

  async function refreshModels() {
    if (!detail) return;
    setBusy(true);
    try {
      const d = await api(`/api/admin/providers/${detail.id}/models/refresh`, { method: "POST" });
      setModels(d.models || []);
      setMsg(`Fetched ${d.added ?? 0} models`);
      setTimeout(() => setMsg(""), 2500);
    } catch (e) { setMsg(e.message); }
    finally { setBusy(false); }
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
      setMsg("Strategy saved");
      setTimeout(() => setMsg(""), 2500);
    } catch (e) { setMsg(e.message); }
  }

  if (detail) {
    return (
      <div className="page">
        <div className="page-head">
          <button className="btn btn-ghost btn-sm" onClick={() => { setDetail(null); setMsg(""); }}>← Back</button>
          <h2>{detail.slug}</h2>
          <span className="banner">{msg}</span>
        </div>

        <div className="card">
          <div className="card-title">Keys</div>
          {keys.length > 1 && (
            <div className="strategy-row">
              <select value={strategy} onChange={(e) => { setStrategy(e.target.value); saveStrategy({ key_strategy: e.target.value }); }}>
                <option value="ordered">Ordered failover</option>
                <option value="round-robin">Round-robin</option>
              </select>
              {strategy === "round-robin" && (
                <>
                  <input type="number" min="1" max="10000" value={rrBatch} title="Requests per key before switching"
                    onChange={(e) => setRrBatch(e.target.value)}
                    onBlur={() => saveStrategy()}
                    onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
                  <span className="faint small">per key</span>
                </>
              )}
            </div>
          )}
          <Table head={["Label", "Key", "On", "Last used", "Last error", ""]}
            empty="No keys. Requests to this provider will fail until you add one."
            rows={keys.map((k) => (
              <tr key={k.id}>
                <td>{k.label || <span className="faint">unlabeled</span>}</td>
                <td className="mono faint">{k.masked}</td>
                <td>
                  <label className="switch">
                    <input type="checkbox" checked={!!k.enabled} onChange={(e) => act(() => api(`/api/admin/keys/${k.id}`, { method: "PATCH", body: { enabled: e.target.checked } }))} />
                    <span />
                  </label>
                </td>
                <td className="faint small">{fmtDate(k.last_used)}</td>
                <td className="faint small err-text">{k.last_error || "—"}</td>
                <td className="row-actions">
                  <button className="btn btn-danger btn-sm" onClick={() => act(() => api(`/api/admin/keys/${k.id}`, { method: "DELETE" }), "Key deleted")}>Delete</button>
                </td>
              </tr>
            ))} />
          <div className="form-row">
            <input placeholder="Label (e.g. main)" value={newKey.label} onChange={(e) => setNewKey({ ...newKey, label: e.target.value })} />
            <input placeholder="API key" value={newKey.key} onChange={(e) => setNewKey({ ...newKey, key: e.target.value })} />
            <button className="btn btn-primary" onClick={() => { act(() => api("/api/admin/keys", { method: "POST", body: { ...newKey, provider_id: detail.id } }), "Key added"); setNewKey({ label: "", key: "" }); }}>
              Add key
            </button>
          </div>
        </div>

        <div className="card">
          <div className="card-title">
            Models
            <button className="btn btn-neutral btn-sm" onClick={refreshModels} disabled={busy}>{busy ? "Fetching…" : "Refresh list"}</button>
          </div>
          <div className="form-row" style={{ marginTop: 0 }}>
            <input placeholder="Model name (e.g. mistral-small-latest)" value={newModel} onChange={(e) => setNewModel(e.target.value)} />
            <button className="btn btn-primary" onClick={addModel} disabled={!newModel.trim()}>Add model</button>
          </div>
          {models.length === 0 ? (
            <div className="chart-empty">No models configured. All models are allowed.</div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Model</th><th>On</th><th></th></tr></thead>
                <tbody>
                  {models.map((m) => (
                    <tr key={m.id}>
                      <td className="mono">{m.name}</td>
                      <td>
                        <label className="switch">
                          <input type="checkbox" checked={!!m.enabled} onChange={(e) => act(() => api(`/api/admin/models/${m.id}`, { method: "PATCH", body: { enabled: e.target.checked } }))} />
                          <span />
                        </label>
                      </td>
                      <td className="row-actions">
                        <button className="btn btn-danger btn-sm" onClick={() => act(() => api(`/api/admin/models/${m.id}`, { method: "DELETE" }), "Model removed")}>Delete</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <div className="page-head">
        <h2>Providers</h2>
        <span className="banner">{msg}</span>
        <button className="btn btn-primary" onClick={() => { setForm({ ...blank, pick: available[0]?.slug || "__custom__", base_url: available[0]?.base_url || "", auth_scheme: available[0]?.auth_scheme || "bearer" }); setShowAdd(true); }}>
          Add provider
        </button>
      </div>

      {showAdd && (
        <Modal title="Add provider" onClose={() => setShowAdd(false)}>
          <div className="field">
            <label>Provider</label>
            <select value={form.pick} onChange={(e) => {
              const pick = e.target.value;
              const c = catalog.find((x) => x.slug === pick);
              setForm({ ...form, pick, base_url: c?.base_url || form.base_url, auth_scheme: c?.auth_scheme || "bearer", slug: "", name: "" });
            }}>
              {available.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
              <option value="__custom__">Custom provider…</option>
            </select>
          </div>
          {isCustom && (
            <>
              <div className="field"><label>Slug</label>
                <input placeholder="my-provider" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} /></div>
              <div className="field"><label>Display name</label>
                <input placeholder="My Provider" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            </>
          )}
          <div className="field"><label>Base URL {isCustom ? "" : "(editable)"}</label>
            <input className="mono" value={form.base_url} onChange={(e) => setForm({ ...form, base_url: e.target.value })} placeholder="https://api.example.com/v1" /></div>
          <div className="field"><label>Auth scheme</label>
            <select value={form.auth_scheme} onChange={(e) => setForm({ ...form, auth_scheme: e.target.value })}>
              <option value="bearer">Bearer (Authorization)</option>
              <option value="x-api-key">x-api-key (Anthropic)</option>
            </select>
          </div>
          <div className="modal-foot">
            <button className="btn btn-ghost" onClick={() => setShowAdd(false)}>Cancel</button>
            <button className="btn btn-primary" onClick={submitProvider}>Add provider</button>
          </div>
        </Modal>
      )}

      <div className="card">
        <Table head={["Provider", "Base URL", "Auth", "Keys", ""]}
          empty="No providers. Add one to start routing."
          rows={providers.map((p) => (
            <tr key={p.id} className="data-row" onClick={() => setDetail(p)}>
              <td>
                <span className="mono" style={{ fontWeight: 500 }}>{p.slug}</span>
                <span className="faint small" style={{ marginLeft: 8 }}>{p.name !== p.slug ? p.name : ""}</span>
              </td>
              <td className="mono faint">{p.base_url}</td>
              <td className="small muted">{p.auth_scheme}</td>
              <td>{p.active_keys}/{p.total_keys}</td>
              <td className="row-actions" onClick={(e) => e.stopPropagation()}>
                <button className="btn btn-danger btn-sm" onClick={() => confirm(`Delete ${p.slug}, its keys and models?`) && act(() => api(`/api/admin/providers/${p.id}`, { method: "DELETE" }), "Deleted")}>
                  Delete
                </button>
              </td>
            </tr>
          ))} />
      </div>
    </div>
  );
}

// ---------- Tokens ----------

export function Tokens() {
  const [tokens, setTokens] = useState([]);
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState("");
  const [created, setCreated] = useState("");
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    const d = await api("/api/admin/tokens").catch(() => ({ tokens: [] }));
    setTokens(d.tokens || []);
  }, []);
  useEffect(() => { load(); }, [load]);

  async function act(fn, okMsg) {
    try { await fn(); setMsg(okMsg || ""); setTimeout(() => setMsg(""), 2500); await load(); }
    catch (e) { setMsg(e.message); }
  }

  async function create() {
    try {
      const d = await api("/api/admin/tokens", { method: "POST", body: { name } });
      setCreated(d.token); setName("");
      setShowCreate(false);
      await load();
    } catch (e) { setMsg(e.message); }
  }

  return (
    <div className="page">
      <div className="page-head">
        <h2>API keys</h2>
        <span className="banner">{msg}</span>
        <button className="btn btn-primary" onClick={() => setShowCreate(true)}>Create API key</button>
      </div>
      {created && (
        <div className="token-new" style={{ marginBottom: 16 }}>
          <span className="muted small">Copy now, shown once:</span>
          <code>{created}</code>
          <button className="btn btn-neutral btn-sm" onClick={() => navigator.clipboard.writeText(created)}>Copy</button>
        </div>
      )}
      <div className="card">
        <Table head={["Name", "Token", "Created", "Last used", "On", ""]}
          empty="No API keys yet"
          rows={tokens.map((t) => (
            <tr key={t.id}>
              <td>{t.name || <span className="faint">unnamed</span>}</td>
              <td className="mono">{t.token}</td>
              <td className="faint small">{fmtDate(t.created_at)}</td>
              <td className="faint small">{fmtDate(t.last_used)}</td>
              <td>
                <label className="switch">
                  <input type="checkbox" checked={!!t.active} onChange={(e) => act(() => api(`/api/admin/tokens/${t.id}`, { method: "PATCH", body: { active: e.target.checked } }))} />
                  <span />
                </label>
              </td>
              <td className="row-actions">
                <button className="btn btn-danger btn-sm" onClick={() => confirm("Delete token?") && act(() => api(`/api/admin/tokens/${t.id}`, { method: "DELETE" }), "Deleted")}>Delete</button>
              </td>
            </tr>
          ))} />
      </div>

      {showCreate && (
        <Modal title="Create API key" onClose={() => setShowCreate(false)}>
          <div className="field">
            <label>Name</label>
            <input autoFocus placeholder="Token name (e.g. laptop, coder)" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="modal-foot">
            <button className="btn btn-ghost" onClick={() => setShowCreate(false)}>Cancel</button>
            <button className="btn btn-primary" onClick={create} disabled={!name}>Create</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ---------- Settings ----------

export function Settings({ onLogout }) {
  return (
    <div className="page">
      <div className="page-head">
        <h2>Settings</h2>
        <button className="btn btn-ghost" onClick={onLogout}>Sign out</button>
      </div>
      <div className="card">
        <div className="card-title">API usage</div>
        <pre className="code-block">{`# chat completion (provider-prefixed model)
curl ${location.origin}/v1/chat/completions \\
  -H "Authorization: Bearer <router-token>" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "mistral/zai-glm-5-3-flash-vibe-free",
    "messages": [{"role": "user", "content": "Say OK"}]
  }'

# model must be 'provider/model'; there is no default provider
# "stream": true returns Server-Sent Events`}</pre>
      </div>
    </div>
  );
}
