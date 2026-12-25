import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, randomBytes, scrypt as scryptCallback } from "node:crypto";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import path from "node:path";

const scrypt = promisify(scryptCallback);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function findProof(nonce, difficulty) {
  const prefix = "0".repeat(difficulty);
  for (let counter = 0; counter < 5_000_000; counter++) {
    const hash = createHash("sha256").update(nonce + ":" + counter).digest("hex");
    if (hash.startsWith(prefix)) return counter;
  }
  throw new Error("Proof-of-work search limit reached");
}

test("Work serves only public assets and protects jobs behind login", async t => {
  const salt = randomBytes(16);
  const accessCode = "Test-Only-Code-9274";
  const hash = await scrypt(accessCode, salt, 64);
  const secret = randomBytes(48).toString("base64url");
  const child = spawn(process.execPath, ["server.mjs"], {
    cwd: root,
    env: {
      ...process.env,
      HOST: "127.0.0.1",
      PORT: "0",
      NODE_ENV: "test",
      TRUST_PROXY: "false",
      WORK_HUMAN_SECRET: secret,
      WORK_USERS_JSON: JSON.stringify([{ userId: "test-user", salt: salt.toString("base64url"), hash: hash.toString("base64url") }]),
      WORK_JOBS_JSON: JSON.stringify({ jobs: [{ title: "Oferta privada de prueba", phone: "+15555550123" }] })
    },
    stdio: ["ignore", "pipe", "pipe"]
  });
  let output = "";
  let errors = "";
  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");
  child.stdout.on("data", chunk => { output += chunk; });
  child.stderr.on("data", chunk => { errors += chunk; });

  let baseUrl;
  try {
    baseUrl = await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("Server startup timed out. " + errors)), 8000);
      const inspect = () => {
        const match = output.match(/Work server listening on 127\.0\.0\.1:(\d+)/);
        if (match) { clearTimeout(timeout); resolve("http://127.0.0.1:" + match[1]); }
      };
      child.stdout.on("data", inspect);
      child.once("error", error => { clearTimeout(timeout); reject(error); });
      child.once("exit", code => { clearTimeout(timeout); reject(new Error("Server exited early (" + code + "). " + errors)); });
      inspect();
    });

    const health = await fetch(baseUrl + "/healthz");
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { status: "ok", service: "work" });

    const home = await fetch(baseUrl + "/");
    assert.equal(home.status, 200);
    assert.match(await home.text(), /id="empleos" hidden/);
    assert.equal(home.headers.get("content-security-policy")?.includes("frame-ancestors 'none'"), true);
    assert.equal((await fetch(baseUrl + "/styles.css")).status, 200);
    assert.equal((await fetch(baseUrl + "/app.js")).status, 200);

    for (const privatePath of ["/server.mjs", "/package.json", "/README.md", "/.env.example", "/.gitignore", "/data/jobs.json"]) {
      assert.equal((await fetch(baseUrl + privatePath)).status, 404, privatePath + " must not be public");
    }

    const anonymousJobs = await fetch(baseUrl + "/api/jobs");
    assert.equal(anonymousJobs.status, 401);
    assert.equal((await (await fetch(baseUrl + "/api/session")).json()).authenticated, false);

    const challengeResponse = await fetch(baseUrl + "/api/human/challenge");
    assert.equal(challengeResponse.status, 200);
    const challenge = await challengeResponse.json();
    const counter = await findProof(challenge.nonce, challenge.difficulty);
    const verifyResponse = await fetch(baseUrl + "/api/human/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ challengeId: challenge.challengeId, counter, holdMs: 1000, website: "" })
    });
    assert.equal(verifyResponse.status, 200);
    const verification = await verifyResponse.json();
    assert.equal(verification.verified, true);

    const loginResponse = await fetch(baseUrl + "/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: "test-user", accessCode, humanToken: verification.token })
    });
    assert.equal(loginResponse.status, 200);
    const cookie = loginResponse.headers.get("set-cookie")?.split(";")[0];
    assert.ok(cookie, "login must set an HttpOnly session cookie");
    assert.match(loginResponse.headers.get("set-cookie"), /HttpOnly/);

    const privateJobs = await fetch(baseUrl + "/api/jobs", { headers: { Cookie: cookie } });
    assert.equal(privateJobs.status, 200);
    assert.deepEqual(await privateJobs.json(), { jobs: [{ title: "Oferta privada de prueba", phone: "+15555550123" }] });
    assert.equal((await (await fetch(baseUrl + "/api/session", { headers: { Cookie: cookie } })).json()).authenticated, true);

    const logout = await fetch(baseUrl + "/api/auth/logout", { method: "POST", headers: { Cookie: cookie } });
    assert.equal(logout.status, 200);
    assert.equal((await fetch(baseUrl + "/api/jobs", { headers: { Cookie: cookie } })).status, 401);
  } finally {
    child.kill("SIGTERM");
  }
});
