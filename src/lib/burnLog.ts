import { ZONES } from "./zones";

export const BURN_LOG_KEY = "burnwise-burn-done";

/** A burn the user marked as finished. Kept in this browser; a copy is sent to the server when online (see sendBurnRecord). */
export type BurnRecord = {
  id: string;
  rid?: string; // random UUID, makes re-sending safe (a duplicate is ignored by the server)
  sentAt?: string; // set once the server confirmed it received a copy
  zoneId: string;
  zoneName: string;
  rai: number;
  material: string;
  markedAt?: string; // when the user said they would burn here
  doneAt: string; // ISO, when the user says the burn finished
  note: string;
  photo?: string; // small JPEG data URL, stays in this browser
  verdictAtDone: string; // what the sample criteria said when it was recorded
  sample: boolean; // zone data was sample data
  pm?: PmSummary; // PM2.5 near the station around the burn (not proof the burn caused it)
};

export type PmSummary = {
  baseline: number | null; // median PM2.5 in the hours before "will burn"
  peak: number | null; // highest since "will burn"
  last: number | null; // latest reading
  stationName: string;
  stationKm: number;
  confirmed: boolean; // station coordinates confirmed
  test?: boolean; // TEST station (simulated / bench data), never a real measurement
};

export type BurnLog = { records: BurnRecord[] };
export const EMPTY_LOG: BurnLog = { records: [] };

/** Shrinks a photo so a few dozen fit in localStorage (about 80 KB each). */
export async function resizeImage(file: File, maxSide = 800, quality = 0.7): Promise<string> {
  let bmp: ImageBitmap;
  try { bmp = await createImageBitmap(file, { imageOrientation: "from-image" }); } catch { bmp = await createImageBitmap(file); }
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas unavailable");
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  return canvas.toDataURL("image/jpeg", quality);
}

/** Sends a copy to the server. The local record stays either way. Returns ok only when the server confirmed receipt. */
export async function sendBurnRecord(r: BurnRecord): Promise<{ ok: boolean; message?: string }> {
  const rid = r.rid ?? assignRid(r.id); // records saved before sending existed get their id now
  if (!rid) return { ok: false, message: "อ่านรายการในเครื่องไม่ได้" };
  const zone = ZONES.find((z) => z.id === r.zoneId);
  try {
    const res = await fetch("/api/burn-records", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: rid, zoneId: r.zoneId, zoneName: r.zoneName, lat: zone?.lat, lon: zone?.lon, rai: r.rai, material: r.material,
        markedAt: r.markedAt, doneAt: r.doneAt, note: r.note, photo: r.photo, verdictAtDone: r.verdictAtDone, sample: r.sample, pm: r.pm,
      }),
    });
    const j = (await res.json().catch(() => null)) as { status?: string; message?: string } | null;
    if (res.ok && j?.status === "ok") { markSent(r.id); return { ok: true }; }
    return { ok: false, message: j?.message ?? "ส่งไม่สำเร็จ" };
  } catch {
    return { ok: false, message: "เชื่อมต่อไม่ได้ ตรวจสอบอินเทอร์เน็ต" };
  }
}

/** Marks a stored record as sent. Reads storage directly so it never works from a stale copy. */
function markSent(id: string) {
  try {
    const log = JSON.parse(localStorage.getItem(BURN_LOG_KEY) ?? "null") as BurnLog | null;
    if (!log?.records) return;
    const rec = log.records.find((x) => x.id === id);
    if (!rec) return; // user deleted it meanwhile
    rec.sentAt = new Date().toISOString();
    localStorage.setItem(BURN_LOG_KEY, JSON.stringify(log));
    window.dispatchEvent(new Event("burnwise:storage"));
  } catch { /* storage unavailable: the record just stays "not sent" */ }
}

/** Gives an old stored record a send id and saves it, so a retry after a failure reuses the same id. */
function assignRid(id: string): string | null {
  try {
    const log = JSON.parse(localStorage.getItem(BURN_LOG_KEY) ?? "null") as BurnLog | null;
    const rec = log?.records?.find((x) => x.id === id);
    if (!log || !rec) return null;
    rec.rid ??= crypto.randomUUID();
    localStorage.setItem(BURN_LOG_KEY, JSON.stringify(log));
    return rec.rid;
  } catch { return null; }
}
