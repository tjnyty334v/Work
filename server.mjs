import http from "node:http";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || "0.0.0.0";
const SECRET = process.env.WORK_HUMAN_SECRET;
const CHALLENGE_TTL_MS = 2 * 60 * 1000;
const TOKEN_TTL_MS = 5 * 60 * 1000;
const HOLD_MIN_MS = 900;
const HOLD_MAX_MS = 15000;
const POW_ZERO_HEX = 4; // 16 bits; tune after measuring on low-end phones.
const challenges = new Map();
const limits = new Map();
const usedTokens = new Map();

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

function clientKey(req) {
  // Do not trust X-Forwarded-For unless a known reverse proxy is explicitly configured.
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
  const filePath = path.resolve(ROOT, "." + requested);
  if (!filePath.startsWith(ROOT + path.sep)) {
    res.writeHead(403); res.end("Forbidden"); return;
  }
  try {
    const info = await stat(filePath);
    if (!info.isFile()) throw new Error("Not a file");
    const body = await readFile(filePath);
    res.writeHead(200, {
      "Content-Type": mime[path.extname(filePath)] || "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "same-origin",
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

    if (req.method === "POST" && url.pathname === "/api/auth/login") {
      if (!rateAllowed("login:" + ip, 10, 60_000)) {
        return send(res, 429, { message: "No se pudo completar el acceso. Inténtalo más tarde." });
      }
      const body = await readJson(req);
      if (!validateHumanToken(body.humanToken, ip)) {
        return send(res, 403, { message: "Completa nuevamente la verificación humana." });
      }
      // Authentication remains closed until a private user/code database is configured.
      return send(res, 503, { message: "El acceso privado aún no está configurado en el servidor." });
    }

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
}, 60_000).unref();

server.listen(PORT, HOST, () => {
  console.log("Work server listening on " + HOST + ":" + PORT);
});
