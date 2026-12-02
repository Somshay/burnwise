// Refresh src/data/pai-farmland.json from OpenStreetMap (Overpass). Run: node scripts/refresh-farmland.mjs
import { writeFileSync } from "node:fs";

// Keep in sync with PAI_BBOX in src/lib/config.ts
const BBOX = { west: 98.2, south: 19.1, east: 98.7, north: 19.6 };
const ENDPOINTS = ["https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter"];
const MAX_FEATURES = 4000;

const query = `[out:json][timeout:40];way["landuse"~"^(farmland|orchard|vineyard|farmyard)$"](${BBOX.south},${BBOX.west},${BBOX.north},${BBOX.east});out geom qt;`;

let json;
for (const url of ENDPOINTS) {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "User-Agent": "BurnWise/0.1", "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ data: query }),
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) { console.error(url, "HTTP", res.status); continue; }
    json = await res.json();
    break;
  } catch (e) {
    console.error(url, e.message);
  }
}
if (!json) { console.error("Overpass unavailable, snapshot not changed"); process.exit(1); }

const features = [];
for (const e of json.elements ?? []) {
  const g = e.geometry;
  if (!g || g.length < 4) continue;
  const ring = g.map((p) => [Math.round(p.lon * 1e5) / 1e5, Math.round(p.lat * 1e5) / 1e5]);
  const a = ring[0], b = ring[ring.length - 1];
  if (a[0] !== b[0] || a[1] !== b[1]) continue;
  features.push({ type: "Feature", properties: { landuse: e.tags?.landuse ?? "", crop: e.tags?.crop ?? "" }, geometry: { type: "Polygon", coordinates: [ring] } });
  if (features.length >= MAX_FEATURES) break;
}
const out = { geojson: { type: "FeatureCollection", features }, count: features.length, truncated: features.length >= MAX_FEATURES, snapshotAt: new Date().toISOString().slice(0, 10) };
writeFileSync(new URL("../src/data/pai-farmland.json", import.meta.url), JSON.stringify(out));
console.log("Saved", features.length, "polygons");
