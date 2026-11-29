import catalog from "./catalog.json";

const RETRYABLE = new Set([401, 403, 408, 425, 429, 500, 502, 503, 504]);
const COOKIE_NAME = "rt_admin";
const COOKIE_USER = "rt_user";
const RETENTION_MS = 90 * 24 * 3600 * 1000;
const COOKIE_MAX_AGE = 365 * 24 * 3600; // 1 year

// provider_models + providers.key_strategy are created lazily so deploys without a schema run keep working
let tablesEnsured = null;
function ensureTables(env) {
  if (!tablesEnsured) {
    tablesEnsured = (async () => {
      await env.DB.prepare(
        `CREATE TABLE IF NOT EXISTS provider_models (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          provider_id INTEGER NOT NULL,
          name TEXT NOT NULL,
          enabled INTEGER NOT NULL DEFAULT 1,
          created_at INTEGER NOT NULL,
          UNIQUE(provider_id, name)
        )`
      ).run().catch(() => {});
      await env.DB.prepare("ALTER TABLE providers ADD COLUMN key_strategy TEXT NOT NULL DEFAULT 'ordered'").run().catch(() => {});
      await env.DB.prepare("ALTER TABLE providers ADD COLUMN rr_batch INTEGER NOT NULL DEFAULT 1").run().catch(() => {});
      // multi-user support: users table + scoping columns
      await env.DB.prepare("CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL)").run().catch(() => {});
      await env.DB.prepare("ALTER TABLE providers ADD COLUMN user_id TEXT NOT NULL DEFAULT ''").run().catch(() => {});
      await env.DB.prepare("ALTER TABLE client_tokens ADD COLUMN user_id TEXT NOT NULL DEFAULT ''").run().catch(() => {});
      // slug uniqueness becomes per-user (SQLite cannot drop the old UNIQUE constraint, so migrate)
      const info = await env.DB.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='providers'").first().catch(() => null);
      if (info?.sql && /slug\s+TEXT\s+NOT\s+NULL\s+UNIQUE/i.test(info.sql)) {
        await env.DB.batch([
          env.DB.prepare(`CREATE TABLE providers_mig (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id TEXT NOT NULL DEFAULT '',
            slug TEXT NOT NULL, name TEXT NOT NULL, base_url TEXT NOT NULL,
            auth_scheme TEXT NOT NULL DEFAULT 'bearer',
            key_strategy TEXT NOT NULL DEFAULT 'ordered',
            rr_batch INTEGER NOT NULL DEFAULT 1,
            created_at INTEGER NOT NULL,
            UNIQUE(user_id, slug)
          )`),
          env.DB.prepare(`INSERT INTO providers_mig (id,user_id,slug,name,base_url,auth_scheme,key_strategy,rr_batch,created_at)
            SELECT id, COALESCE(user_id,''), slug, name, base_url, auth_scheme,
              COALESCE(key_strategy,'ordered'), COALESCE(rr_batch,1), created_at FROM providers`),
          env.DB.prepare("DROP TABLE providers"),
          env.DB.prepare("ALTER TABLE providers_mig RENAME TO providers"),
        ]).catch(() => {});
      }
    })();
  }
  return tablesEnsured;
}

// round-robin state per isolate: provider_id -> requests seen
const rrCounters = new Map();
function rotateKeys(keys, provider) {
  const strategy = provider.key_strategy || "ordered";
  if (strategy !== "round-robin" || keys.length < 2) return keys;
  const batch = Math.max(1, Number(provider.rr_batch) || 1);
  const n = rrCounters.get(provider.id) || 0;
  rrCounters.set(provider.id, n + 1);
  const start = Math.floor(n / batch) % keys.length;
  return start ? [...keys.slice(start), ...keys.slice(0, start)] : keys;
}

// ---------- helpers ----------

function json(data, status = 200, headers = {}) {
  const h = new Headers({ "content-type": "application/json" });
  for (const [k, v] of Object.entries(headers)) {
    if (Array.isArray(v)) v.forEach((x) => h.append(k, x));
    else h.set(k, v);
  }
  return new Response(JSON.stringify(data), { status, headers: h });
}

function openaiError(status, message, type = "invalid_request_error") {
  return json({ error: { message, type, code: status } }, status);
}

async function sha256(s) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return new Uint8Array(d);
}

async function safeEq(a, b) {
  const [da, db] = await Promise.all([sha256(String(a)), sha256(String(b))]);
  let diff = da.length ^ db.length;
  for (let i = 0; i < Math.max(da.length, db.length); i++) diff |= (da[i] || 0) ^ (db[i] || 0);
  return diff === 0;
}

function getCookie(request, name) {
  const raw = request.headers.get("cookie") || "";
  for (const part of raw.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return null;
}

function clientIp(request) {
  return request.headers.get("cf-connecting-ip") || "unknown";
}

// best-effort in-memory login rate limit (per isolate)
const loginAttempts = new Map();
function loginAllowed(ip) {
  const now = Date.now();
  const rec = loginAttempts.get(ip);
  if (!rec || now - rec.ts > 15 * 60 * 1000) {
    loginAttempts.set(ip, { ts: now, n: 1 });
    return true;
  }
  rec.n++;
  return rec.n <= 10;
}

function brief(text, n = 180) {
  const s = String(text || "").replace(/\s+/g, " ").trim();
  return s.length > n ? s.slice(0, n) + "…" : s;
}

function maskKey(key) {
  const k = String(key);
  return k.length <= 8 ? "••••" : k.slice(0, 4) + "••••" + k.slice(-4);
}

function logRequest(env, ctx, row) {
  ctx.waitUntil(
    env.DB.prepare(
      `INSERT INTO requests (ts, token_id, provider, model, key_id, status, latency_ms, ttfb_ms,
        prompt_tokens, completion_tokens, cached_tokens, reasoning_tokens, streaming, retries, error)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
    )
      .bind(
        row.ts, row.token_id ?? null, row.provider, row.model, row.key_id ?? null,
        row.status, row.latency_ms ?? null, row.ttfb_ms ?? null,
        row.prompt_tokens ?? null, row.completion_tokens ?? null,
        row.cached_tokens ?? null, row.reasoning_tokens ?? null,
        row.streaming ? 1 : 0, row.retries ?? 0, row.error ?? null
      )
      .run()
      .catch(() => {})
  );
  if (Math.random() < 0.02) {
    ctx.waitUntil(
      env.DB.prepare("DELETE FROM requests WHERE ts < ?").bind(Date.now() - RETENTION_MS).run().catch(() => {})
    );
  }
}

// ---------- client API (/v1/*) ----------

async function checkClientToken(request, env) {
  const auth = request.headers.get("authorization") || "";
  const alt = request.headers.get("x-api-key") || "";
  let token = null;
  if (auth.toLowerCase().startsWith("bearer ")) token = auth.slice(7).trim();
  else if (alt) token = alt.trim();
  if (!token) return { ok: false };
  const row = await env.DB.prepare("SELECT id, COALESCE(user_id,'') AS uid FROM client_tokens WHERE token=? AND active=1").bind(token).first();
  return row ? { ok: true, id: row.id, uid: row.uid } : { ok: false };
}

function upstreamHeaders(provider, key) {
  const h = { "content-type": "application/json" };
  if ((provider.auth_scheme || "bearer") === "x-api-key") {
    h["x-api-key"] = key;
    if (provider.slug === "anthropic") h["anthropic-version"] = "2023-06-01";
  } else {
    h["authorization"] = "Bearer " + key;
  }
  return h;
}

function passThroughHeaders(upstreamHeaders) {
  const h = new Headers();
  const ct = upstreamHeaders.get("content-type");
  if (ct) h.set("content-type", ct);
  return h;
}

async function handleChat(request, env, ctx) {
  const auth = await checkClientToken(request, env);
  if (!auth.ok) return openaiError(401, "Missing or invalid API key. Send 'Authorization: Bearer <token>'.", "auth_error");

  let body;
  try {
    body = await request.json();
  } catch {
    return openaiError(400, "Request body must be valid JSON.");
  }
  const model = body?.model;
  if (!model || typeof model !== "string") return openaiError(400, "'model' is required.");

  // resolve provider: model must be "provider/model"
  const slash = model.indexOf("/");
  if (slash <= 0) return openaiError(400, `Model must be 'provider/model' (e.g. 'mistral/mistral-small-latest').`);
  const prefix = model.slice(0, slash).toLowerCase();
  const provider = await env.DB.prepare("SELECT * FROM providers WHERE slug=? AND user_id=?").bind(prefix, auth.uid).first();
  if (!provider) return openaiError(400, `No provider matched '${prefix}'. Add it in the dashboard first.`);
  const upstreamModel = model.slice(slash + 1);

  const keys = (
    await env.DB.prepare("SELECT * FROM provider_keys WHERE provider_id=? AND enabled=1 ORDER BY id").bind(provider.id).all()
  ).results;
  if (!keys.length) return openaiError(503, `Provider '${provider.slug}' has no enabled keys.`);

  // model allowlist: only enforced when models are configured for the provider
  await ensureTables(env);
  const hasModels = await env.DB.prepare("SELECT 1 FROM provider_models WHERE provider_id=? LIMIT 1").bind(provider.id).first();
  if (hasModels) {
    const allowed = await env.DB.prepare("SELECT 1 FROM provider_models WHERE provider_id=? AND name=? AND enabled=1")
      .bind(provider.id, upstreamModel).first();
    if (!allowed) return openaiError(404, `Model '${upstreamModel}' is not enabled on '${provider.slug}'. Enable it in the dashboard.`);
  }

  const tryOrder = rotateKeys(keys, provider);
  const isStream = body.stream === true;
  const payload = JSON.stringify({ ...body, model: upstreamModel });
  const endpoint = provider.base_url.replace(/\/+$/, "") + "/chat/completions";

  let retries = 0;
  let lastErr = null;

  for (const k of tryOrder) {
    const t0 = Date.now();
    let resp;
    try {
      resp = await fetch(endpoint, { method: "POST", headers: upstreamHeaders(provider, k.key), body: payload });
    } catch {
      lastErr = { status: 0, msg: "network error" };
      if (retries < tryOrder.length - 1) retries++;
      continue;
    }
    const ttfb = Date.now() - t0;

    if (RETRYABLE.has(resp.status)) {
      const errText = await resp.text().catch(() => "");
      lastErr = { status: resp.status, msg: brief(errText) };
      ctx.waitUntil(
        env.DB.prepare("UPDATE provider_keys SET last_error=? WHERE id=?")
          .bind(`HTTP ${resp.status}: ${lastErr.msg}`.slice(0, 300), k.id).run().catch(() => {})
      );
      if (retries < tryOrder.length - 1) retries++;
      continue;
    }

    // success (2xx) or non-retryable provider error (400/404/422...): pass through
    ctx.waitUntil(
      env.DB.prepare("UPDATE provider_keys SET last_used=?, last_error=NULL WHERE id=?").bind(Date.now(), k.id).run().catch(() => {})
    );
    ctx.waitUntil(
      env.DB.prepare("UPDATE client_tokens SET last_used=? WHERE id=?").bind(Date.now(), auth.id).run().catch(() => {})
    );

    const baseLog = {
      ts: Date.now(), token_id: auth.id, provider: provider.slug, model: upstreamModel,
      key_id: k.id, status: resp.status, ttfb_ms: ttfb, streaming: isStream, retries,
      error: resp.ok ? null : `HTTP ${resp.status}`,
    };

    if (isStream && resp.body) {
      const [toClient, toParse] = resp.body.tee();
      let usage = null;
      let buf = "";
      const dec = new TextDecoder();
      const parser = new TransformStream({
        transform(chunk, ctrl) {
          ctrl.enqueue(chunk);
          buf += dec.decode(chunk, { stream: true });
          const lines = buf.split("\n");
          buf = lines.pop() || "";
          for (const line of lines) {
            const s = line.trim();
            if (!s.startsWith("data:")) continue;
            const data = s.slice(5).trim();
            if (!data || data === "[DONE]") continue;
            try {
              const j = JSON.parse(data);
              if (j.usage) usage = j.usage;
            } catch {}
          }
        },
        flush() {
          logRequest(env, ctx, {
            ...baseLog,
            latency_ms: Date.now() - t0,
            prompt_tokens: usage?.prompt_tokens ?? null,
            completion_tokens: usage?.completion_tokens ?? null,
            cached_tokens: usage?.prompt_tokens_details?.cached_tokens ?? null,
            reasoning_tokens: usage?.completion_tokens_details?.reasoning_tokens ?? null,
          });
        },
      });
      return new Response(toClient.pipeThrough(parser), { status: resp.status, headers: passThroughHeaders(resp.headers) });
    }

    const text = await resp.text();
    let usage = null;
    try {
      const j = JSON.parse(text);
      usage = j.usage || null;
    } catch {}
    logRequest(env, ctx, {
      ...baseLog,
      latency_ms: Date.now() - t0,
      prompt_tokens: usage?.prompt_tokens ?? null,
      completion_tokens: usage?.completion_tokens ?? null,
      cached_tokens: usage?.prompt_tokens_details?.cached_tokens ?? null,
      reasoning_tokens: usage?.completion_tokens_details?.reasoning_tokens ?? null,
      error: resp.ok ? null : `HTTP ${resp.status}: ${brief(text, 120)}`,
    });
    const h = passThroughHeaders(resp.headers);
    if (!h.get("content-type")) h.set("content-type", "application/json");
    return new Response(text, { status: resp.status, headers: h });
  }

  // every key failed
  logRequest(env, ctx, {
    ts: Date.now(), token_id: auth.id, provider: provider.slug, model: upstreamModel,
    key_id: null, status: lastErr?.status || 502, latency_ms: null, ttfb_ms: null,
    streaming: isStream, retries, error: `all keys failed: HTTP ${lastErr?.status ?? 0} ${lastErr?.msg ?? ""}`.slice(0, 300),
  });
  return openaiError(502, `All ${tryOrder.length} key(s) for '${provider.slug}' failed. Last error: HTTP ${lastErr?.status ?? 0} ${lastErr?.msg ?? ""}.`, "upstream_error");
}

async function handleModels(request, env) {
  const auth = await checkClientToken(request, env);
  if (!auth.ok) return openaiError(401, "Missing or invalid API key.", "auth_error");
  const rows = (
    await env.DB.prepare(
      "SELECT DISTINCT provider, model, MAX(ts) AS latest FROM requests WHERE status < 400 GROUP BY provider, model ORDER BY latest DESC LIMIT 200"
    ).all()
  ).results;
  return json({
    object: "list",
    data: rows.map((r) => ({ id: `${r.provider}/${r.model}`, object: "model", owned_by: r.provider })),
  });
}

// ---------- admin API (/api/*) ----------

async function isAdmin(request, env) {
  const token = env.ADMIN_TOKEN || "";
  if (!token) return false;
  // header auth (agents/CLI): 'Authorization: Bearer <ADMIN_TOKEN>' or 'X-Admin-Token'
  const auth = request.headers.get("authorization") || "";
  const bearer = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  const alt = request.headers.get("x-admin-token") || "";
  if (bearer || alt) return safeEq(bearer || alt, token);
  // cookie auth (dashboard UI)
  const c = getCookie(request, COOKIE_NAME);
  return c ? safeEq(c, token) : false;
}

function adminCookie(value) {
  if (value === null) {
    return `${COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;
  }
  return `${COOKIE_NAME}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${COOKIE_MAX_AGE}`;
}

function userCookie(value) {
  if (value === null) {
    return `${COOKIE_USER}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
  }
  return `${COOKIE_USER}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${COOKIE_MAX_AGE}`;
}

async function handleAdmin(request, env, ctx, url) {
  const path = url.pathname;

  // ----- auth routes -----
  if (path === "/api/auth/login" && request.method === "POST") {
    const ip = clientIp(request);
    if (!loginAllowed(ip)) return json({ error: "Too many attempts. Try later." }, 429);
    let token = "";
    try {
      token = (await request.json()).token || "";
    } catch {}
    if (!env.ADMIN_TOKEN || !(await safeEq(token, env.ADMIN_TOKEN))) return json({ error: "Invalid secret." }, 401);
    return json({ ok: true }, 200, { "set-cookie": adminCookie(token) });
  }
  if (path === "/api/auth/logout" && request.method === "POST") {
    return json({ ok: true }, 200, { "set-cookie": [adminCookie(null), userCookie(null)] });
  }
  if (path === "/api/auth/check") {
    const multi = env.AUTH_MODE === "multi";
    if (multi) {
      await ensureTables(env);
      const c = getCookie(request, COOKIE_USER);
      const u = c ? await env.DB.prepare("SELECT id FROM users WHERE id=?").bind(c).first().catch(() => null) : null;
      return u ? json({ mode: "multi", authed: true, id: u.id }) : json({ mode: "multi", authed: false }, 401);
    }
    return (await isAdmin(request, env)) ? json({ mode: "single", authed: true }) : json({ mode: "single", authed: false }, 401);
  }
  if (path === "/api/auth/user" && request.method === "POST") {
    const b = await request.json().catch(() => ({}));
    // no id given: generate one and set the cookie (auto onboarding)
    let id = String(b.id || "").trim().toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 40);
    if (!id) {
      const bytes = new Uint8Array(6);
      crypto.getRandomValues(bytes);
      id = "u-" + Array.from(bytes, (x) => x.toString(16).padStart(2, "0")).join("");
    }
    if (!/^[a-z0-9-]{2,40}$/.test(id)) return json({ error: "Pick an id with 2-40 characters: a-z, 0-9, -." }, 400);
    await ensureTables(env);
    await env.DB.prepare("INSERT INTO users (id, name, created_at) VALUES (?,?,?) ON CONFLICT(id) DO NOTHING")
      .bind(id, String(b.name || "").slice(0, 60), Date.now()).run();
    return json({ ok: true, id }, 200, { "set-cookie": userCookie(id) });
  }

  // ----- everything below requires auth: admin secret (single) or user id cookie (multi) -----
  const db = env.DB;
  const method = request.method;
  let uid = null;
  if (env.AUTH_MODE === "multi") {
    const c = getCookie(request, COOKIE_USER);
    const u = c ? await db.prepare("SELECT id FROM users WHERE id=?").bind(c).first().catch(() => null) : null;
    if (!u) return json({ error: "unauthorized" }, 401);
    uid = c;
  } else if (!(await isAdmin(request, env))) {
    return json({ error: "unauthorized" }, 401);
  }
  await ensureTables(env);
  const tokScope = uid ? " AND token_id IN (SELECT id FROM client_tokens WHERE user_id=?)" : "";

  if (path === "/api/admin/catalog" && method === "GET") {
    return json(catalog);
  }

  // ----- overview / analytics -----
  if (path === "/api/admin/overview" && method === "GET") {
    const hours = Math.min(parseInt(url.searchParams.get("range") || "24", 10) || 24, 24 * 90);
    const since = Date.now() - hours * 3600 * 1000;
    const bucket = hours <= 48 ? "%Y-%m-%dT%H:00" : "%Y-%m-%d";
    const totals = await db.prepare(
      `SELECT COUNT(*) c, COALESCE(SUM(prompt_tokens),0) pt, COALESCE(SUM(completion_tokens),0) ct,
        COALESCE(SUM(cached_tokens),0) kt, COALESCE(SUM(reasoning_tokens),0) rt,
        COALESCE(AVG(latency_ms),0) al, COALESCE(AVG(ttfb_ms),0) at,
        SUM(CASE WHEN status>=400 OR status=0 THEN 1 ELSE 0 END) errs
       FROM requests WHERE ts>?${tokScope}`
    ).bind(...(uid ? [since, uid] : [since])).first();
    const series = (
      await db.prepare(
        `SELECT strftime('${bucket}', ts/1000, 'unixepoch') b, COUNT(*) c,
          SUM(CASE WHEN status>=400 OR status=0 THEN 1 ELSE 0 END) e,
          COALESCE(SUM(prompt_tokens),0) pt, COALESCE(SUM(completion_tokens),0) ct,
          COALESCE(SUM(cached_tokens),0) kt
         FROM requests WHERE ts>?${tokScope} GROUP BY b ORDER BY b`
      ).bind(...(uid ? [since, uid] : [since])).all()
    ).results;
    const byModel = (
      await db.prepare(
        `SELECT provider, model, COUNT(*) c, COALESCE(SUM(prompt_tokens+completion_tokens),0) t,
          COALESCE(SUM(cached_tokens),0) kt, COALESCE(AVG(latency_ms),0) l,
          SUM(CASE WHEN status>=400 OR status=0 THEN 1 ELSE 0 END) e
         FROM requests WHERE ts>?${tokScope} GROUP BY provider, model ORDER BY t DESC LIMIT 10`
      ).bind(...(uid ? [since, uid] : [since])).all()
    ).results;
    const topTokens = (
      await db.prepare(
        `SELECT COALESCE(ct.name, 'unnamed') name, COUNT(*) c,
          COALESCE(SUM(r.prompt_tokens + r.completion_tokens),0) t
         FROM requests r LEFT JOIN client_tokens ct ON ct.id = r.token_id
         WHERE r.ts>?${uid ? " AND r.token_id IN (SELECT id FROM client_tokens WHERE user_id=?)" : ""} GROUP BY r.token_id ORDER BY t DESC LIMIT 6`
      ).bind(...(uid ? [since, uid] : [since])).all()
    ).results;
    return json({ range_hours: hours, totals, series, by_model: byModel, top_tokens: topTokens });
  }

  // ----- request log -----
  if (path === "/api/admin/requests" && method === "GET") {
    const limit = Math.min(parseInt(url.searchParams.get("limit") || "50", 10) || 50, 200);
    const offset = parseInt(url.searchParams.get("offset") || "0", 10) || 0;
    const filter = url.searchParams.get("filter") || "all";
    let where = "";
    if (filter === "error") where = "WHERE r.status>=400 OR r.status=0";
    else if (filter === "ok") where = "WHERE r.status<400";
    if (uid) where += (where ? " AND" : "WHERE") + " r.token_id IN (SELECT id FROM client_tokens WHERE user_id=?)";
    const rows = (
      await db.prepare(
        `SELECT r.*, ct.name token_name,
          CASE WHEN r.key_id IS NULL THEN NULL ELSE substr(pk.key,1,4) || '…' || substr(pk.key,-4) END key_masked
         FROM requests r
         LEFT JOIN client_tokens ct ON ct.id = r.token_id
         LEFT JOIN provider_keys pk ON pk.id = r.key_id ${where}
         ORDER BY r.id DESC LIMIT ? OFFSET ?`
      ).bind(...(uid ? [uid, limit, offset] : [limit, offset])).all()
    ).results;
    return json({ requests: rows });
  }

  // ----- providers CRUD -----
  if (path === "/api/admin/providers" && method === "GET") {
    const q = `SELECT p.*, COUNT(CASE WHEN k.enabled=1 THEN 1 END) active_keys, COUNT(k.id) total_keys
     FROM providers p LEFT JOIN provider_keys k ON k.provider_id=p.id ${uid ? "WHERE p.user_id=?" : ""} GROUP BY p.id ORDER BY p.slug`;
    const rows = (await (uid ? db.prepare(q).bind(uid) : db.prepare(q)).all()).results;
    return json({ providers: rows });
  }
  if (path === "/api/admin/providers" && method === "POST") {
    const b = await request.json().catch(() => ({}));
    const slug = String(b.slug || "").toLowerCase().replace(/[^a-z0-9-]/g, "");
    const name = String(b.name || slug).slice(0, 80);
    const baseUrl = String(b.base_url || "").trim().replace(/\/+$/, "");
    const scheme = b.auth_scheme === "x-api-key" ? "x-api-key" : "bearer";
    if (!/^[a-z0-9-]{1,40}$/.test(slug)) return json({ error: "Invalid slug (a-z, 0-9, -)." }, 400);
    if (!/^https:\/\/[a-z0-9.-]+[a-z0-9]/i.test(baseUrl)) return json({ error: "base_url must be a valid https URL." }, 400);
    try {
      const r = await db.prepare("INSERT INTO providers (user_id,slug,name,base_url,auth_scheme,created_at) VALUES (?,?,?,?,?,?)")
        .bind(uid || "", slug, name, baseUrl, scheme, Date.now()).run();
      return json({ ok: true, id: r.meta.last_row_id });
    } catch (e) {
      return json({ error: "Provider slug already exists." }, 409);
    }
  }
  const provMatch = path.match(/^\/api\/admin\/providers\/(\d+)$/);
  if (provMatch) {
    const id = Number(provMatch[1]);
    if (method === "PATCH") {
      const b = await request.json().catch(() => ({}));
      const cur = await db.prepare("SELECT * FROM providers WHERE id=?" + (uid ? " AND user_id=?" : "")).bind(...(uid ? [id, uid] : [id])).first();
      if (!cur) return json({ error: "not found" }, 404);
      const name = b.name !== undefined ? String(b.name).slice(0, 80) : cur.name;
      const baseUrl = b.base_url !== undefined ? String(b.base_url).trim().replace(/\/+$/, "") : cur.base_url;
      const scheme = b.auth_scheme !== undefined ? (b.auth_scheme === "x-api-key" ? "x-api-key" : "bearer") : cur.auth_scheme;
      const strategy = b.key_strategy !== undefined ? (b.key_strategy === "round-robin" ? "round-robin" : "ordered") : (cur.key_strategy || "ordered");
      const rrBatch = b.rr_batch !== undefined ? Math.min(Math.max(parseInt(b.rr_batch, 10) || 1, 1), 10000) : (cur.rr_batch || 1);
      if (!/^https:\/\/[a-z0-9.-]+[a-z0-9]/i.test(baseUrl)) return json({ error: "base_url must be a valid https URL." }, 400);
      await db.prepare("UPDATE providers SET name=?, base_url=?, auth_scheme=?, key_strategy=?, rr_batch=? WHERE id=?")
        .bind(name, baseUrl, scheme, strategy, rrBatch, id).run();
      return json({ ok: true });
    }
    if (method === "DELETE") {
      const owns = await db.prepare("SELECT id FROM providers WHERE id=?" + (uid ? " AND user_id=?" : "")).bind(...(uid ? [id, uid] : [id])).first();
      if (!owns) return json({ error: "not found" }, 404);
      await db.prepare("DELETE FROM provider_keys WHERE provider_id=?").bind(id).run();
      await db.prepare("DELETE FROM providers WHERE id=?").bind(id).run();
      await db.prepare("DELETE FROM provider_models WHERE provider_id=?").bind(id).run();
      return json({ ok: true });
    }
  }

  // ----- provider models (allowlist) -----
  const modelsMatch = path.match(/^\/api\/admin\/providers\/(\d+)\/models$/);
  if (modelsMatch) {
    const pid = Number(modelsMatch[1]);
    const p = await db.prepare("SELECT * FROM providers WHERE id=?" + (uid ? " AND user_id=?" : "")).bind(...(uid ? [pid, uid] : [pid])).first();
    if (!p) return json({ error: "not found" }, 404);
    await ensureTables(env);
    if (method === "GET") {
      const models = (await db.prepare("SELECT id, name, enabled FROM provider_models WHERE provider_id=? ORDER BY name").bind(pid).all()).results;
      return json({ models });
    }
    if (method === "POST") {
      const b = await request.json().catch(() => ({}));
      const name = String(b.name || "").trim().slice(0, 120);
      if (!name) return json({ error: "Model name is required." }, 400);
      await db.prepare("INSERT INTO provider_models (provider_id,name,enabled,created_at) VALUES (?,?,1,?) ON CONFLICT(provider_id,name) DO NOTHING")
        .bind(pid, name, Date.now()).run();
      const models = (await db.prepare("SELECT id, name, enabled FROM provider_models WHERE provider_id=? ORDER BY name").bind(pid).all()).results;
      return json({ ok: true, models });
    }
  }
  const refreshMatch = path.match(/^\/api\/admin\/providers\/(\d+)\/models\/refresh$/);
  if (refreshMatch && method === "POST") {
    const pid = Number(refreshMatch[1]);
    const p = await db.prepare("SELECT * FROM providers WHERE id=?" + (uid ? " AND user_id=?" : "")).bind(...(uid ? [pid, uid] : [pid])).first();
    if (!p) return json({ error: "not found" }, 404);
    const key = await db.prepare("SELECT key FROM provider_keys WHERE provider_id=? AND enabled=1 ORDER BY id LIMIT 1").bind(pid).first();
    if (!key) return json({ error: "Provider has no enabled keys." }, 400);
    let resp;
    try {
      resp = await fetch(p.base_url.replace(/\/+$/, "") + "/models", { headers: upstreamHeaders(p, key.key) });
    } catch {
      return json({ error: "Could not reach the provider /models endpoint." }, 502);
    }
    if (!resp.ok) return json({ error: `Upstream returned HTTP ${resp.status}.` }, 502);
    const j = await resp.json().catch(() => null);
    const names = [...new Set((j?.data || []).map((x) => String(x?.id || x?.name || "").trim()).filter(Boolean))].slice(0, 500);
    if (!names.length) return json({ error: "No models found in the upstream response." }, 502);
    await ensureTables(env);
    await db.batch(
      names.map((n) =>
        db.prepare("INSERT INTO provider_models (provider_id,name,enabled,created_at) VALUES (?,?,1,?) ON CONFLICT(provider_id,name) DO NOTHING")
          .bind(pid, n, Date.now())
      )
    );
    const models = (await db.prepare("SELECT id, name, enabled FROM provider_models WHERE provider_id=? ORDER BY name").bind(pid).all()).results;
    return json({ ok: true, added: names.length, models });
  }
  const modelMatch = path.match(/^\/api\/admin\/models\/(\d+)$/);
  if (modelMatch) {
    const id = Number(modelMatch[1]);
    const scope = uid ? " AND provider_id IN (SELECT id FROM providers WHERE user_id=?)" : "";
    if (method === "PATCH") {
      const b = await request.json().catch(() => ({}));
      const enabled = b.enabled === false || b.enabled === 0 ? 0 : 1;
      await db.prepare("UPDATE provider_models SET enabled=? WHERE id=?" + scope).bind(...(uid ? [enabled, id, uid] : [enabled, id])).run();
      return json({ ok: true });
    }
    if (method === "DELETE") {
      await db.prepare("DELETE FROM provider_models WHERE id=?" + scope).bind(...(uid ? [id, uid] : [id])).run();
      return json({ ok: true });
    }
  }

  // ----- provider keys CRUD -----
  if (path === "/api/admin/keys" && method === "GET") {
    const pid = url.searchParams.get("provider_id");
    let q = `SELECT k.id, k.provider_id, k.label, k.enabled, k.last_used, k.last_error, k.created_at,
              p.slug provider, substr(k.key,1,4) || '…' || substr(k.key,-4) masked
             FROM provider_keys k JOIN providers p ON p.id=k.provider_id`;
    const rows = pid
      ? (await db.prepare(q + ` WHERE k.provider_id=?${uid ? " AND p.user_id=?" : ""} ORDER BY k.id`).bind(...(uid ? [Number(pid), uid] : [Number(pid)])).all()).results
      : (await db.prepare(q + `${uid ? " WHERE p.user_id=?" : ""} ORDER BY k.id`).bind(...(uid ? [uid] : [])).all()).results;
    return json({ keys: rows });
  }
  if (path === "/api/admin/keys" && method === "POST") {
    const b = await request.json().catch(() => ({}));
    const pid = Number(b.provider_id);
    const key = String(b.key || "").trim();
    const label = String(b.label || "").slice(0, 60);
    if (!pid || !key) return json({ error: "provider_id and key are required." }, 400);
    const p = await db.prepare("SELECT id FROM providers WHERE id=?" + (uid ? " AND user_id=?" : "")).bind(...(uid ? [pid, uid] : [pid])).first();
    if (!p) return json({ error: "provider not found" }, 404);
    await db.prepare("INSERT INTO provider_keys (provider_id,label,key,created_at) VALUES (?,?,?,?)")
      .bind(pid, label, key, Date.now()).run();
    return json({ ok: true });
  }
  const keyMatch = path.match(/^\/api\/admin\/keys\/(\d+)$/);
  if (keyMatch) {
    const id = Number(keyMatch[1]);
    const scope = uid ? " AND provider_id IN (SELECT id FROM providers WHERE user_id=?)" : "";
    if (method === "PATCH") {
      const b = await request.json().catch(() => ({}));
      const enabled = b.enabled === false || b.enabled === 0 ? 0 : 1;
      await db.prepare("UPDATE provider_keys SET enabled=? WHERE id=?" + scope).bind(...(uid ? [enabled, id, uid] : [enabled, id])).run();
      return json({ ok: true });
    }
    if (method === "DELETE") {
      await db.prepare("DELETE FROM provider_keys WHERE id=?" + scope).bind(...(uid ? [id, uid] : [id])).run();
      return json({ ok: true });
    }
  }

  // ----- client tokens CRUD -----
  if (path === "/api/admin/tokens" && method === "GET") {
    const rows = (await db.prepare("SELECT id, token, name, active, created_at, last_used FROM client_tokens" + (uid ? " WHERE user_id=? ORDER BY id" : " ORDER BY id")).bind(...(uid ? [uid] : [])).all()).results;
    return json({ tokens: rows });
  }
  if (path === "/api/admin/tokens" && method === "POST") {
    const b = await request.json().catch(() => ({}));
    const name = String(b.name || "").slice(0, 60);
    const bytes = new Uint8Array(24);
    crypto.getRandomValues(bytes);
    const token = "rt_" + Array.from(bytes, (x) => x.toString(16).padStart(2, "0")).join("");
    await db.prepare("INSERT INTO client_tokens (token,name,user_id,created_at) VALUES (?,?,?,?)").bind(token, name, uid || "", Date.now()).run();
    return json({ ok: true, token });
  }
  const tokMatch = path.match(/^\/api\/admin\/tokens\/(\d+)$/);
  if (tokMatch) {
    const id = Number(tokMatch[1]);
    const scope = uid ? " AND user_id=?" : "";
    if (method === "PATCH") {
      const b = await request.json().catch(() => ({}));
      const active = b.active === false || b.active === 0 ? 0 : 1;
      await db.prepare("UPDATE client_tokens SET active=? WHERE id=?" + scope).bind(...(uid ? [active, id, uid] : [active, id])).run();
      return json({ ok: true });
    }
    if (method === "DELETE") {
      await db.prepare("DELETE FROM client_tokens WHERE id=?" + scope).bind(...(uid ? [id, uid] : [id])).run();
      return json({ ok: true });
    }
  }

  return json({ error: "not found" }, 404);
}

// ---------- entry ----------

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;
    try {
      if (path === "/v1/chat/completions" && request.method === "POST") return await handleChat(request, env, ctx);
      if (path === "/v1/models" && request.method === "GET") return await handleModels(request, env);
      if (path.startsWith("/api/")) return await handleAdmin(request, env, ctx, url);
      if (path === "/healthz") return json({ ok: true });
      return env.ASSETS.fetch(request);
    } catch (e) {
      return openaiError(500, "Internal error: " + brief(e?.message || e, 120), "server_error");
    }
  },
};
