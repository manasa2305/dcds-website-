/**
 * Runs Supabase's own database, sign-in and API servers in Docker, without the Supabase
 * CLI, and applies the migrations. Everything is thrown away by `stop`.
 *
 *   node tests/backend/stack.mjs up       start, and print the settings for .env.local
 *   node tests/backend/stack.mjs stop     remove the containers
 *   node tests/backend/stack.mjs test     start, build the site, run the tests, remove everything
 */
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { createHmac, randomBytes } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const ports = { gateway: 54921, site: 3947 };
const net = "eventops-test";
const names = { db: `${net}-db`, auth: `${net}-auth`, rest: `${net}-rest`, gateway: `${net}-gateway` };
// Made up afresh on every run, for containers that listen on this computer alone.
const secret = randomBytes(32).toString("hex");
const password = randomBytes(16).toString("hex");

const part = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
function key(role) {
  const body = `${part({ alg: "HS256", typ: "JWT" })}.${part({ role, iss: "supabase", iat: 1_700_000_000, exp: 2_000_000_000 })}`;
  return `${body}.${createHmac("sha256", secret).update(body).digest("base64url")}`;
}
export const settings = {
  NEXT_PUBLIC_API_MODE: "live",
  NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${ports.gateway}`,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: key("anon"),
  SUPABASE_SERVICE_ROLE_KEY: key("service_role"),
};

const docker = (...args) => execFileSync("docker", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const sql = (text, user = "postgres") =>
  execFileSync("docker", ["exec", "-i", "-e", `PGPASSWORD=${password}`, names.db, "psql", "-h", "127.0.0.1", "-U", user, "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-qAt"], { input: text, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] });

async function until(what, check) {
  for (let i = 0; i < 120; i++) {
    try {
      if (await check()) return;
    } catch {}
    await new Promise((done) => setTimeout(done, 500));
  }
  throw new Error(`${what} did not start within a minute.`);
}

export function stop() {
  spawnSync("docker", ["rm", "-fv", ...Object.values(names)], { stdio: "ignore" });
  spawnSync("docker", ["network", "rm", net], { stdio: "ignore" });
}

export async function up() {
  stop();
  docker("network", "create", net);
  const run = (name, ...args) => docker("run", "-d", "--name", name, "--network", net, ...args);
  run(names.db, "-e", `POSTGRES_PASSWORD=${password}`, "-e", `JWT_SECRET=${secret}`, "supabase/postgres:17.6.1.011");
  await until("The database", () => sql("select 1 from pg_roles where rolname = 'authenticator'", "supabase_admin").trim() === "1");
  sql(`alter user authenticator password '${password}'; alter user supabase_auth_admin password '${password}';`, "supabase_admin");

  run(names.auth,
    "-e", "GOTRUE_API_HOST=0.0.0.0", "-e", "GOTRUE_API_PORT=9999", "-e", `API_EXTERNAL_URL=${settings.NEXT_PUBLIC_SUPABASE_URL}`,
    "-e", "GOTRUE_DB_DRIVER=postgres", "-e", `GOTRUE_DB_DATABASE_URL=postgres://supabase_auth_admin:${password}@${names.db}:5432/postgres`,
    "-e", "GOTRUE_SITE_URL=http://localhost:3000", "-e", `GOTRUE_JWT_SECRET=${secret}`, "-e", "GOTRUE_JWT_EXP=3600",
    "-e", "GOTRUE_JWT_AUD=authenticated", "-e", "GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated", "-e", "GOTRUE_JWT_ADMIN_ROLES=service_role",
    "-e", "GOTRUE_EXTERNAL_EMAIL_ENABLED=true", "-e", "GOTRUE_MAILER_AUTOCONFIRM=true", "-e", "GOTRUE_DISABLE_SIGNUP=false",
    "supabase/gotrue:v2.180.0");
  // What Supabase puts in front of the two servers: /auth/v1 and /rest/v1 on one address, open to browsers on any site.
  const conf = `events{} http{ resolver 127.0.0.11; client_max_body_size 20m; large_client_header_buffers 4 32k; server{ listen 80;
    proxy_hide_header Access-Control-Allow-Origin; add_header Access-Control-Allow-Origin * always;
    add_header Access-Control-Allow-Headers "authorization, apikey, content-type, x-client-info, x-supabase-api-version" always;
    add_header Access-Control-Allow-Methods "GET, POST, PUT, PATCH, DELETE" always;
    if ($request_method = OPTIONS) { return 204; }
    location /auth/v1/ { set $a ${names.auth}; rewrite ^/auth/v1/(.*)$ /$1 break; proxy_pass http://$a:9999; }
    location /rest/v1/ { set $r ${names.rest}; rewrite ^/rest/v1/(.*)$ /$1 break; proxy_pass http://$r:3000; } } }`;
  run(names.gateway, "-p", `127.0.0.1:${ports.gateway}:80`, "nginx:alpine", "sh", "-c", `echo '${conf}' > /etc/nginx/nginx.conf && nginx -g 'daemon off;'`);
  const answers = (path) => async () => (await fetch(settings.NEXT_PUBLIC_SUPABASE_URL + path, { headers: { apikey: settings.NEXT_PUBLIC_SUPABASE_ANON_KEY } })).ok;
  await until("Supabase Auth", answers("/auth/v1/health"));

  // As "postgres", the role that applies migrations in a hosted project.
  const folder = join(root, "supabase/migrations");
  for (const file of readdirSync(folder).sort()) sql(`begin;\n${readFileSync(join(folder, file), "utf8")}\ncommit;`);

  run(names.rest, "-e", `PGRST_DB_URI=postgres://authenticator:${password}@${names.db}:5432/postgres`, "-e", "PGRST_DB_SCHEMAS=public",
    "-e", "PGRST_DB_ANON_ROLE=anon", "-e", `PGRST_JWT_SECRET=${secret}`, "-e", "PGRST_DB_MAX_ROWS=1000", "postgrest/postgrest:v13.0.5");
  await until("PostgREST", async () => (await fetch(`${settings.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/`, { headers: { Authorization: `Bearer ${settings.SUPABASE_SERVICE_ROLE_KEY}` } })).ok);
}

async function test() {
  const env = { ...process.env, ...settings, API_URL: `http://127.0.0.1:${ports.site}` };
  const next = join(root, "node_modules/next/dist/bin/next");
  let site;
  try {
    const build = new Promise((done, fail) => spawn(process.execPath, [next, "build"], { cwd: root, env, stdio: ["ignore", "ignore", "inherit"] }).on("exit", (code) => (code ? fail(new Error("The build failed.")) : done())));
    await Promise.all([up(), build]);
    site = spawn(process.execPath, [next, "start", "-H", "127.0.0.1", "-p", String(ports.site)], { cwd: root, env, stdio: ["ignore", "ignore", "inherit"] });
    await until("The site", async () => (await fetch(`${env.API_URL}/api/session`)).status === 401);
    const files = readdirSync(join(root, "tests/backend")).filter((file) => file.endsWith(".test.mjs")).map((file) => join("tests/backend", file));
    process.exitCode = spawnSync(process.execPath, ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "--test", "--test-reporter=spec", ...files], { cwd: root, env, stdio: "inherit" }).status ?? 1;
  } finally {
    site?.kill();
    stop();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const command = process.argv[2];
  if (command === "up") {
    await up();
    console.log(Object.entries(settings).map(([name, value]) => `${name}=${value}`).join("\n"));
  } else if (command === "stop") stop();
  else if (command === "test") await test();
  else {
    console.error("Use: node tests/backend/stack.mjs up | stop | test");
    process.exitCode = 1;
  }
}
