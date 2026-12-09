import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { formatThaiDateTime } from "../format";

/**
 * LINE Messaging API (LINE Notify was shut down in 2025, so this uses a LINE Official Account).
 * Env (server only, never NEXT_PUBLIC_):
 *   LINE_CHANNEL_ACCESS_TOKEN  long-lived channel access token
 *   LINE_ADMIN_TO              comma-separated user IDs (U...) or group IDs (C...) to notify
 *   LINE_CHANNEL_SECRET        only for the webhook that tells an admin their ID (/api/line/webhook)
 */
const PUSH_URL = "https://api.line.me/v2/bot/message/push";
const REPLY_URL = "https://api.line.me/v2/bot/message/reply";
const ID_RE = /^[UCR][0-9a-f]{32}$/;

export function lineConfigured(): boolean {
  return Boolean(process.env.LINE_CHANNEL_ACCESS_TOKEN && lineTargets().length);
}

function lineTargets(): string[] {
  return (process.env.LINE_ADMIN_TO ?? "").split(",").map((s) => s.trim()).filter((s) => ID_RE.test(s));
}

/**
 * Pushes one text message to every admin target. `retryKey` (a UUID) makes LINE drop duplicates of the same
 * event for 24 h, so a client retry never notifies twice. Returns true only if every target accepted it.
 */
export async function pushLine(text: string, retryKey: string): Promise<boolean> {
  const token = process.env.LINE_CHANNEL_ACCESS_TOKEN;
  const targets = lineTargets();
  if (!token || !targets.length) return false;
  const results = await Promise.all(targets.map(async (to, i) => {
    const res = await fetch(PUSH_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        // one key per target: the same key on two requests would make LINE treat the second as a duplicate
        "X-Line-Retry-Key": i === 0 ? retryKey : uuidVariant(retryKey, i),
      },
      body: JSON.stringify({ to, messages: [{ type: "text", text: text.slice(0, 4900) }] }),
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    }).catch(() => null);
    // 409 = LINE already accepted this retry key earlier, so the admin did get it
    return Boolean(res && (res.ok || res.status === 409));
  }));
  return results.every(Boolean);
}

/** Deterministic per-target UUID derived from the event key. */
function uuidVariant(key: string, i: number): string {
  const h = createHmac("sha256", String(i)).update(key).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export function verifyLineSignature(rawBody: string, signature: string | null): boolean {
  const secret = process.env.LINE_CHANNEL_SECRET;
  if (!secret || !signature) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest();
  let given: Buffer;
  try { given = Buffer.from(signature, "base64"); } catch { return false; }
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function replyLine(replyToken: string, text: string): Promise<void> {
  const token = process.env.LINE_CHANNEL_ACCESS_TOKEN;
  if (!token) return;
  await fetch(REPLY_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ replyToken, messages: [{ type: "text", text }] }),
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);
}

export const lineTime = (iso: string) => `${formatThaiDateTime(iso)} น.`;

export const mapLink = (lat: number, lon: number) => `https://www.google.com/maps?q=${lat.toFixed(5)},${lon.toFixed(5)}`;
