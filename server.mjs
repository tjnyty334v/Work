import http from "node:http";
import { isIP } from "node:net";
import { createHash, createHmac, randomBytes, timingSafeEqual, scrypt as scryptCallback } from "node:crypto";
import { promisify } from "node:util";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || "0.0.0.0";
const SECRET = process.env.WORK_HUMAN_SECRET;
const CHALLENGE_TTL_MS = 2 * 60 * 1000;
const TOKEN_TTL_MS = 5 * 60 * 1000;
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const scrypt = promisify(scryptCallback);
const sessions = new Map();
const HOLD_MIN_MS = 900;
const HOLD_MAX_MS = 15000;
const POW_ZERO_HEX = 4; // 16 bits; tune after measuring on low-end phones.
const challenges = new Map();
const limits = new Map();
const usedTokens = new Map();
const PUBLIC_FILES = new Set(["/index.html", "/styles.css", "/app.js"]);

if (!SECRET || SECRET.length < 32) {
  console.error("WORK_HUMAN_SECRET is required and must contain at least 32 characters.");
  process.exit(1);
}

const mime = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml", ".ico": "image/x-icon"
};

function send(res, status, body, extra = {}) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "same-origin",
    ...extra
  });
  res.end(JSON.stringify(body));
}

function parseUsers() {
  try {
    const users = JSON.parse(process.env.WORK_USERS_JSON || "[]");
    if (!Array.isArray(users)) throw new Error("WORK_USERS_JSON must be an array");
    return users.filter(user => user && typeof user.userId === "string" && typeof user.salt === "string" && typeof user.hash === "string");
  } catch (error) { console.error("Invalid WORK_USERS_JSON:", error.message); process.exit(1); }
}
const USERS = parseUsers();
function cookieValue(req, name) {
  for (const item of String(req.headers.cookie || "").split(";")) {
    const index = item.indexOf("=");
    if (index > -1 && item.slice(0, index).trim() === name) return decodeURIComponent(item.slice(index + 1).trim());
  }
  return "";
}
function sessionCookie(value, maxAge) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return "work_session=" + encodeURIComponent(value) + "; HttpOnly; SameSite=Strict; Path=/; Max-Age=" + maxAge + secure;
}
function getSession(req) {
  const value = cookieValue(req, "work_session");
  const [id, signature] = value.split(".");
  if (!id || !signature) return null;
  const expected = createHmac("sha256", SECRET).update(id).digest("base64url");
  if (!safeEqualText(signature, expected)) return null;
  const session = sessions.get(id);
  if (!session || Date.now() >= session.expiresAt) { sessions.delete(id); return null; }
  return session;
}
async function verifyCredentials(userId, accessCode) {
  const user = USERS.find(item => safeEqualText(item.userId, userId));
  if (!user) { await scrypt(accessCode, randomBytes(16), 64); return false; }
  const salt = Buffer.from(user.salt, "base64url");
  const expected = Buffer.from(user.hash, "base64url");
  if (salt.length < 16 || expected.length !== 64) return false;
  const actual = await scrypt(accessCode, salt, expected.length);
  return timingSafeEqual(expected, actual);
}
function clientKey(req) {
  // Only enable this when the application is behind a reverse proxy you control.
  if (process.env.TRUST_PROXY === "true") {
    const forwarded = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
    if (isIP(forwarded)) return forwarded;
  }
  return req.socket.remoteAddress || "unknown";
}

function rateAllowed(key, max, windowMs) {
  const now = Date.now();
  let entry = limits.get(key);
  if (!entry || now >= entry.resetAt) {
    entry = { count: 0, resetAt: now + windowMs };
    limits.set(key, entry);
  }
  entry.count += 1;
  return entry.count <= max;
}

async function readJson(req) {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 8192) throw new Error("Request too large");
  }
  return JSON.parse(raw || "{}");
}

function leadingZeroHash(nonce, counter) {
  return createHash("sha256").update(nonce + ":" + String(counter)).digest("hex");
}

function signToken(payload) {
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = createHmac("sha256", SECRET).update(encoded).digest("base64url");
  return encoded + "." + signature;
}

function safeEqualText(a, b) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

function validateHumanToken(token, ip) {
  if (typeof token !== "string" || token.length > 2048) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const expected = createHmac("sha256", SECRET).update(parts[0]).digest("base64url");
  if (!safeEqualText(parts[1], expected)) return false;
  try {
    const payload = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    if (payload.ip !== ip || !Number.isFinite(payload.exp) || Date.now() >= payload.exp || typeof payload.jti !== "string" || usedTokens.has(payload.jti)) return false;
    usedTokens.set(payload.jti, payload.exp);
    return true;
  } catch {
    return false;
  }
}

async function serveStatic(req, res, pathname) {
  const requested = pathname === "/" ? "/index.html" : decodeURIComponent(pathname);
  if (!PUBLIC_FILES.has(requested)) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
    res.end("Not found"); return;
  }
  const filePath = path.resolve(ROOT, "." + requested);
  try {
    const info = await stat(filePath);
    if (!info.isFile()) throw new Error("Not a file");
    const body = await readFile(filePath);
    res.writeHead(200, {
      "Content-Type": mime[path.extname(filePath)] || "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "same-origin",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
      "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
      "Cache-Control": path.extname(filePath) === ".html" ? "no-cache" : "public, max-age=300"
    });
    res.end(body);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", "http://localhost");
  const ip = clientKey(req);

  try {
    if (req.method === "GET" && url.pathname === "/healthz") {
      return send(res, 200, { status: "ok", service: "work" });
    }

    if (req.method === "GET" && url.pathname === "/api/human/challenge") {
      if (!rateAllowed("challenge:" + ip, 30, 60_000)) {
        return send(res, 429, { message: "Demasiadas solicitudes. Inténtalo más tarde." });
      }
      const id = randomBytes(24).toString("base64url");
      const nonce = randomBytes(32).toString("base64url");
      const expiresAt = Date.now() + CHALLENGE_TTL_MS;
      challenges.set(id, { nonce, ip, expiresAt });
      return send(res, 200, { challengeId: id, nonce, expiresAt, difficulty: POW_ZERO_HEX });
    }

    if (req.method === "POST" && url.pathname === "/api/human/verify") {
      if (!rateAllowed("verify:" + ip, 20, 60_000)) {
        return send(res, 429, { message: "Demasiados intentos. Espera un momento." });
      }
      const body = await readJson(req);
      const record = challenges.get(body.challengeId);
      // Consume the challenge before checking it: failed attempts cannot replay it.
      if (record) challenges.delete(body.challengeId);
      if (!record || record.ip !== ip || Date.now() > record.expiresAt) {
        return send(res, 400, { message: "La verificación expiró. Inténtalo de nuevo." });
      }
      const holdMs = Number(body.holdMs);
      const counter = Number(body.counter);
      const honeypot = typeof body.website === "string" ? body.website : "";
      if (honeypot !== "" || !Number.isSafeInteger(counter) || counter < 0 ||
          !Number.isFinite(holdMs) || holdMs < HOLD_MIN_MS || holdMs > HOLD_MAX_MS) {
        return send(res, 400, { message: "No se pudo completar la verificación humana." });
      }
      const digest = leadingZeroHash(record.nonce, counter);
      if (!digest.startsWith("0".repeat(POW_ZERO_HEX))) {
        return send(res, 400, { message: "La prueba de verificación no es válida." });
      }
      const token = signToken({ ip, jti: randomBytes(24).toString("base64url"), iat: Date.now(), exp: Date.now() + TOKEN_TTL_MS });
      return send(res, 200, { verified: true, token, expiresIn: TOKEN_TTL_MS });
    }

    if (req.method === "GET" && url.pathname === "/api/session") {
      const session = getSession(req);
      return send(res, 200, { authenticated: Boolean(session), userId: session?.userId || null });
    }
    if (req.method === "GET" && url.pathname === "/api/jobs") {
      if (!getSession(req)) return send(res, 401, { message: "Inicia sesión para consultar las ofertas." });
      let catalog;
      try { catalog = JSON.parse(process.env.WORK_JOBS_JSON || '{"jobs":[]}'); }
      catch { return send(res, 503, { message: "El catálogo privado no está configurado correctamente." }); }
      if (!catalog || !Array.isArray(catalog.jobs)) return send(res, 503, { message: "El catálogo privado no está configurado correctamente." });
      return send(res, 200, { jobs: catalog.jobs });
    }
    if (req.method === "POST" && url.pathname === "/api/auth/logout") {
      const session = getSession(req);
      if (session) sessions.delete(session.id);
      return send(res, 200, { loggedOut: true }, { "Set-Cookie": sessionCookie("", 0) });
    }
    if (req.method === "POST" && url.pathname === "/api/auth/login") {
      if (!rateAllowed("login:" + ip, 10, 60_000)) {
        return send(res, 429, { message: "No se pudo completar el acceso. Inténtalo más tarde." });
      }
      const body = await readJson(req);
      if (!validateHumanToken(body.humanToken, ip)) {
        return send(res, 403, { message: "Completa nuevamente la verificación humana." });
      }
      const userId = typeof body.userId === "string" ? body.userId.trim() : "";
      const accessCode = typeof body.accessCode === "string" ? body.accessCode : "";
      if (!userId || !accessCode || userId.length > 80 || accessCode.length > 128 || !(await verifyCredentials(userId, accessCode))) {
        return send(res, 401, { message: "El ID o el código de acceso no son válidos." });
      }
      const id = randomBytes(32).toString("base64url");
      const signature = createHmac("sha256", SECRET).update(id).digest("base64url");
      sessions.set(id, { id, userId, expiresAt: Date.now() + SESSION_TTL_MS });
      return send(res, 200, { authenticated: true, userId, expiresIn: SESSION_TTL_MS }, {
        "Set-Cookie": sessionCookie(id + "." + signature, Math.floor(SESSION_TTL_MS / 1000))
      });
    }

    if ((req.method === "GET" || req.method === "HEAD") && url.pathname === "/data/jobs.json") { res.writeHead(404, { "Cache-Control": "no-store" }); return res.end("Not found"); }
    if (req.method === "GET" && url.pathname.startsWith("/api/")) {
      return send(res, 404, { message: "Endpoint no encontrado." });
    }
    if (req.method !== "GET" && req.method !== "HEAD") {
      return send(res, 405, { message: "Método no permitido." }, { Allow: "GET, HEAD" });
    }
    return serveStatic(req, res, url.pathname);
  } catch (error) {
    const status = error.message === "Request too large" ? 413 : 400;
    return send(res, status, { message: "Solicitud no válida." });
  }
});

setInterval(() => {
  const now = Date.now();
  for (const [id, item] of challenges) if (now > item.expiresAt) challenges.delete(id);
  for (const [key, item] of limits) if (now > item.resetAt) limits.delete(key);
  for (const [id, expiry] of usedTokens) if (now > expiry) usedTokens.delete(id);
  for (const [id, session] of sessions) if (now > session.expiresAt) sessions.delete(id);
}, 60_000).unref();

server.listen(PORT, HOST, () => {
  const address = server.address();
  console.log("Work server listening on " + HOST + ":" + (address && typeof address === "object" ? address.port : PORT));
});
