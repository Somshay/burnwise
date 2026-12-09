import { NextResponse } from "next/server";
import { replyLine, verifyLineSignature } from "@/lib/sources/line";

/**
 * LINE webhook, used only so an admin can find the ID to put in LINE_ADMIN_TO:
 * send "id" to the Official Account (or in a group that has it) and it replies with the user / group ID.
 * Requests without a valid X-Line-Signature are ignored. Nothing is stored.
 */
type LineEvent = { type?: string; replyToken?: string; message?: { type?: string; text?: string }; source?: { type?: string; userId?: string; groupId?: string; roomId?: string } };

export async function POST(request: Request) {
  const raw = await request.text();
  if (!verifyLineSignature(raw, request.headers.get("x-line-signature"))) return new NextResponse("bad signature", { status: 401 });

  let events: LineEvent[] = [];
  try { events = (JSON.parse(raw) as { events?: LineEvent[] }).events ?? []; } catch { return new NextResponse("ok"); }

  await Promise.all(events.map(async (e) => {
    const t = e.message?.text?.trim().toLowerCase();
    if (e.type !== "message" || e.message?.type !== "text" || !e.replyToken || (t !== "id" && t !== "ไอดี")) return;
    const s = e.source ?? {};
    const id = s.type === "group" ? s.groupId : s.type === "room" ? s.roomId : s.userId;
    if (!id) return;
    const where = s.type === "group" ? "กลุ่มนี้" : s.type === "room" ? "ห้องแชทนี้" : "บัญชีของคุณ";
    await replyLine(e.replyToken, `ID ของ${where}:\n${id}\n\nใส่ใน LINE_ADMIN_TO บน Vercel เพื่อรับการแจ้งเตือนจาก BurnWise (หลายคนคั่นด้วยจุลภาค)`);
  }));
  return new NextResponse("ok");
}
