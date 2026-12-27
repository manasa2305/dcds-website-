import "server-only";
import { after } from "next/server";
import { createTransport } from "nodemailer";
import { supportOutbox } from "@/lib/supabase/admin";
import { call } from "./database";

type Email = { id: string; recipient: string; subject: string; body: string; link: string };

/** Any mail server will do, for example Gmail's with an app password. Without these settings emails wait in the database, and everything else works. */
function mailServer() {
  const { SMTP_HOST: host, SMTP_PORT, SMTP_USER: user, SMTP_PASSWORD: pass, SUPPORT_EMAIL_FROM: from } = process.env;
  const site = process.env.SITE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL && `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`);
  if (!host || !from || !site || !process.env.SUPABASE_SERVICE_ROLE_KEY) return undefined;
  const port = Number(SMTP_PORT || 587);
  return {
    from, site: site.replace(/\/+$/, ""),
    // With a password, the connection has to be encrypted.
    transport: createTransport({ host, port, secure: port === 465, requireTLS: Boolean(user) && port !== 465, ...(user && { auth: { user, pass } }), connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 15_000 }),
  };
}
export const emailReady = () => Boolean(mailServer());

/** Sends what is waiting. Nothing here can undo or hold up the change an email is about. */
async function deliver() {
  const server = mailServer();
  if (!server) return;
  const db = supportOutbox();
  const emails = await call<Email[]>(db, "claim_support_emails", { p_limit: 10 });
  await Promise.all(emails.map(async ({ id, recipient, subject, body, link }) => {
    let problem: string | null = null;
    try {
      await server.transport.sendMail({ from: server.from, to: { name: "", address: recipient }, subject, text: `${body}\n\nOpen the ticket: ${server.site}${link}\n\nPlease don't reply to this email. Answer on the ticket's page.\n\nDepartment Society of Cyber Security, VIT Chennai` });
    } catch (error) {
      problem = error instanceof Error ? error.message : "Unknown problem";
      console.error(`Sending support email ${id} failed:`, problem);
    }
    await call(db, "finish_support_email", { p_id: id, p_error: problem });
  }));
}

/** After the answer has gone out, so nobody waits for a mail server. What is missed is picked up the next time. */
export const sendSupportEmails = () => after(() => deliver().catch((error) => console.error("Sending support emails failed:", error)));
