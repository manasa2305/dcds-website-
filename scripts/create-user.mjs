/**
 * Creates an account, or sets the password, name and role of an existing one. This is how
 * the first admin is made. Run it on your own computer: it uses the service-role key.
 *
 *   npm run user:create -- --email someone@example.com --name "Their Name" --role ADMIN
 *
 * It asks for the password, or reads it from USER_PASSWORD.
 */
import { existsSync } from "node:fs";
import { Writable } from "node:stream";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { createClient } from "@supabase/supabase-js";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const { email, name, role } = parseArgs({ options: { email: { type: "string" }, name: { type: "string" }, role: { type: "string", default: "STAFF" } } }).values;

function stop(message) {
  console.error(message);
  process.exit(1);
}
if (!url || !key) stop("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local first.");
if (!email || !name || !["ADMIN", "STAFF"].includes(role)) stop('Use: npm run user:create -- --email someone@example.com --name "Their Name" --role ADMIN|STAFF');

async function ask() {
  process.stdout.write("Password (8 characters or more, not shown): ");
  const input = createInterface({ input: process.stdin, output: new Writable({ write: (_chunk, _encoding, done) => done() }), terminal: true });
  const answer = await input.question("");
  input.close();
  process.stdout.write("\n");
  return answer;
}
const password = process.env.USER_PASSWORD ?? (await ask());
if (password.length < 8) stop("The password must have 8 characters or more.");

const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const found = await supabase.from("profiles").select("id").eq("email", email.toLowerCase()).maybeSingle();
if (found.error) stop(`Couldn't read the profiles table. Have the migrations been applied? (${found.error.message})`);

const account = { password, email_confirm: true, user_metadata: { full_name: name } };
const saved = found.data
  ? await supabase.auth.admin.updateUserById(found.data.id, account)
  : await supabase.auth.admin.createUser({ ...account, email: email.toLowerCase() });
if (saved.error) stop(`Couldn't save the account: ${saved.error.message}`);

const profile = await supabase.from("profiles").update({ full_name: name, role }).eq("id", saved.data.user.id).select().single();
if (profile.error) stop(`The account exists, but its role wasn't set: ${profile.error.message}`);
console.log(`${found.data ? "Updated" : "Created"} ${email} as ${role}.`);
