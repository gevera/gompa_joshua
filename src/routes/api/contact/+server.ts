import { error, json } from "@sveltejs/kit";
import { TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, TURNSTILE_SECRET_KEY } from "$app/env/private";
import type { RequestHandler } from "./$types";

export const prerender = false;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const fields = ["name", "email", "tel", "content", "hear"] as const;
const maxLength: Record<(typeof fields)[number], number> = {
  name: 100,
  email: 200,
  tel: 200,
  content: 3000,
  hear: 200,
};
const MIN_FILL_MS = 3000;
const MAX_FILL_MS = 24 * 60 * 60 * 1000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LINK_RE = /https?:\/\/|www\./gi;

async function verifyTurnstile(token: unknown, ip: string) {
  if (typeof token !== "string" || token === "") return false;
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: new URLSearchParams({ secret: TURNSTILE_SECRET_KEY, response: token, remoteip: ip }),
    });
    if (!res.ok) return false;
    const result = (await res.json()) as { success?: boolean };
    return result.success === true;
  } catch {
    return false;
  }
}

export const POST: RequestHandler = async ({ request, getClientAddress }) => {
  const body = await request.json().catch(() => null);
  if (!body) throw error(400, "Invalid JSON");

  // Bots get a fake success so they have no signal to adapt to.
  const elapsed = Date.now() - Number(body.startedAt);
  if (body.homepage || !(elapsed >= MIN_FILL_MS && elapsed <= MAX_FILL_MS)) {
    return json({ ok: true });
  }

  const data: Record<(typeof fields)[number], string> = {} as never;
  for (const f of fields) {
    const v = body[f];
    if (typeof v !== "string" || v.trim() === "") throw error(400, `Missing field: ${f}`);
    if (v.length > maxLength[f]) throw error(400, `Field too long: ${f}`);
    data[f] = v.trim();
  }

  if (!EMAIL_RE.test(data.email)) throw error(400, "Invalid email");
  const links = fields.reduce((n, f) => n + (data[f].match(LINK_RE)?.length ?? 0), 0);
  if (links > 1) throw error(400, "Too many links");

  if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID) throw error(500, "Telegram relay not configured");
  if (!TURNSTILE_SECRET_KEY) throw error(500, "Spam check not configured");

  if (!(await verifyTurnstile(body.turnstileToken, getClientAddress()))) {
    throw error(403, "Spam check failed");
  }

  const text =
    `<b>New contact — gompa_joshua</b>\n` +
    `<b>Name:</b> ${esc(data.name)}\n` +
    `<b>Email:</b> ${esc(data.email)}\n` +
    `<b>Phone:</b> ${esc(data.tel)}\n` +
    `<b>Message:</b> ${esc(data.content)}\n` +
    `<b>Heard via:</b> ${esc(data.hear)}\n` +
    `<b>Time:</b> ${new Date().toLocaleString("en-US")}`;

  const tg = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: TELEGRAM_CHAT_ID, text, parse_mode: "HTML" }),
  });

  if (!tg.ok) throw error(502, "Failed to deliver message");

  return json({ ok: true });
};
