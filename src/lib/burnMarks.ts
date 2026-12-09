/** Tells the BurnWise admins on LINE that a plot was marked / unmarked (see /api/burn-marks). */
export type MarkNotify = { state: "sending" | "ok" | "failed"; key: string; at: string; verdict?: string };

export async function sendMarkEvent(event: "mark" | "cancel", zoneId: string, at: string, key: string, verdict?: string): Promise<boolean> {
  try {
    const res = await fetch("/api/burn-marks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event, zoneId, at, key, verdict }),
    });
    const j = (await res.json().catch(() => null)) as { status?: string } | null;
    return res.ok && j?.status === "ok";
  } catch {
    return false;
  }
}
