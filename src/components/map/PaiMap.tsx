"use client";
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Circle, CircleMarker, GeoJSON, MapContainer, Marker, Polygon, Popup, TileLayer, ZoomControl, useMap, useMapEvents } from "react-leaflet";
import { PAI_BBOX, PAI_CENTER } from "@/lib/config";
import { formatThaiDateTime } from "@/lib/format";
import ZoneCluster, { type ZonePin } from "./ZoneCluster";
import type { Hotspot } from "@/lib/types";

export type MapProps = {
  boundary?: GeoJSON.GeoJsonObject;
  hotspots?: Hotspot[];
  wind?: { speed: number; direction: number };
  showWind?: boolean;
  showHotspots?: boolean;
  picked?: { lat: number; lon: number } | null;
  onPick?: (p: { lat: number; lon: number }) => void;
  sector?: { origin: { lat: number; lon: number }; windFrom: number } | null;
  tall?: boolean;
  user?: { lat: number; lon: number; accuracy: number } | null;
  zones?: ZonePin[];
  stations?: { id: string; name: string; lat: number; lon: number; label: string; test?: boolean }[];
  showStations?: boolean;
  onZoneSelect?: (id: string) => void;
  focus?: { lat: number; lon: number; seq: number } | null;
  /** Selected plot: pan it into the part of the map not covered by the plot sheet. */
  selected?: { lat: number; lon: number; seq: number } | null;
  /** Fit these points on first show (keeps them clear of the overlays). */
  fitTo?: { lat: number; lon: number }[];
  fill?: boolean; // fill the parent height (single-page hero map)
  farmland?: GeoJSON.GeoJsonObject;
  showFarmland?: boolean;
  label: string;
};

function ClickHandler({ onPick }: { onPick?: MapProps["onPick"] }) {
  useMapEvents({ click: (e) => onPick?.({ lat: e.latlng.lat, lon: e.latlng.lng }) });
  return null;
}

function AttributionPrefix() {
  const map = useMap();
  useEffect(() => { map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>'); }, [map]);
  return null;
}

function FlyToUser({ user }: { user?: MapProps["user"] }) {
  const map = useMap();
  const lat = user?.lat, lon = user?.lon;
  useEffect(() => {
    if (lat !== undefined && lon !== undefined) map.flyTo([lat, lon], Math.max(map.getZoom(), 15), { duration: 1 });
  }, [map, lat, lon]);
  return null;
}

function FlyToFocus({ focus }: { focus?: MapProps["focus"] }) {
  const map = useMap();
  const seq = focus?.seq, lat = focus?.lat, lon = focus?.lon;
  useEffect(() => {
    if (seq !== undefined && lat !== undefined && lon !== undefined) map.flyTo([lat, lon], 17, { duration: 1 });
  }, [map, seq, lat, lon]);
  return null;
}

/** Pan the selected plot to the middle of the map area the sheet leaves free (above it on phones, beside it on desktop). */
function FlyToSelected({ selected }: { selected?: MapProps["selected"] }) {
  const map = useMap();
  const seq = selected?.seq, lat = selected?.lat, lon = selected?.lon;
  useEffect(() => {
    if (seq === undefined || lat === undefined || lon === undefined) return;
    const id = requestAnimationFrame(() => {
      const box = map.getContainer().getBoundingClientRect();
      const sheet = document.querySelector(".zone-sheet")?.getBoundingClientRect();
      const chips = document.querySelector(".hero-chips")?.getBoundingClientRect();
      const top = chips ? chips.bottom - box.top + 8 : 0;
      let free = { x: 0, y: top, w: box.width, h: box.height - top };
      if (sheet) {
        const sideways = sheet.width < box.width * 0.6;
        free = sideways
          ? { x: sheet.right - box.left, y: top, w: box.right - sheet.right, h: box.height - top }
          : { x: 0, y: top, w: box.width, h: Math.max(40, sheet.top - box.top - top) };
      }
      const z = Math.max(map.getZoom(), 14);
      const want = L.point(free.x + free.w / 2, free.y + free.h / 2);
      const center = map.unproject(map.project([lat, lon], z).subtract(want.subtract(L.point(box.width / 2, box.height / 2))), z);
      map.flyTo(center, z, { duration: 0.6 });
    });
    return () => cancelAnimationFrame(id);
  }, [map, seq, lat, lon]);
  return null;
}

function FitOnce({ points }: { points?: MapProps["fitTo"] }) {
  const map = useMap();
  const done = useRef(false);
  useEffect(() => {
    if (done.current || !points?.length) return;
    done.current = true;
    map.whenReady(() => requestAnimationFrame(() => {
      map.invalidateSize();
      // Fit the district (the unit farmers recognise) into the space between the chips and the legend.
      const box = map.getContainer().getBoundingClientRect();
      const chips = document.querySelector(".hero-chips")?.getBoundingClientRect();
      const top = chips ? Math.max(16, chips.bottom - box.top + 8) : 16;
      const wide = box.width >= 720;
      // The phone legend fills in after conditions load, so reserve its max height (34%) rather than its current size.
      const legend = wide ? 0 : Math.max(document.querySelector(".hero-info")?.getBoundingClientRect().height ?? 0, box.height * 0.34);
      // Wide screens show the whole district; on a phone the space above the legend is small, so fit the plots themselves.
      const bounds = wide
        ? L.latLngBounds([[PAI_BBOX.south, PAI_BBOX.west], [PAI_BBOX.north, PAI_BBOX.east]])
        : L.latLngBounds(points.map((p) => [p.lat, p.lon] as [number, number]));
      map.fitBounds(bounds, { paddingTopLeft: [16, top], paddingBottomRight: [68, legend + 24], maxZoom: 14 });
    }));
  }, [map, points]);
  return null;
}

/** "light" | "dark" from <html data-theme>, kept in sync when the user switches. */
function useResolvedTheme(): "light" | "dark" {
  return useSyncExternalStore(
    (cb) => { const o = new MutationObserver(cb); o.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] }); return () => o.disconnect(); },
    () => (document.documentElement.dataset.theme === "dark" ? "dark" : "light"),
    () => "light",
  );
}

const FLAME = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14 0-5.5 3-7 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>';
const TOWER = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.9 16.1C1 12.2 1 5.8 4.9 1.9"/><path d="M7.8 4.7a6.14 6.14 0 0 0-.8 7.5"/><circle cx="12" cy="9" r="2"/><path d="M16.2 4.8c2 2 2.26 5.11.8 7.47"/><path d="M19.1 1.9a9.96 9.96 0 0 1 0 14.1"/><path d="M9.5 18h5"/><path d="m8 22 4-11 4 11"/></svg>';
const hotIcon = L.divIcon({ className: "hot-pin", html: `<span>${FLAME}</span>`, iconSize: [36, 36] });
const stationIcon = (test?: boolean) => L.divIcon({ className: "station-pin", html: `<span class="${test ? "test" : ""}">${TOWER}</span>`, iconSize: [32, 52], iconAnchor: [22, 52] });

function windIcon(dir: number) {
  // Wind blows FROM `dir`, so the arrow points toward dir+180.
  const rot = (dir + 180) % 360;
  return L.divIcon({
    className: "wind-arrow",
    iconSize: [64, 64],
    iconAnchor: [32, 32],
    html: `<svg width="64" height="64" viewBox="0 0 64 64" style="transform:rotate(${rot}deg)" aria-hidden="true"><circle cx="32" cy="32" r="30" fill="rgba(24,100,171,.18)" stroke="#1864ab" stroke-width="1.5"/><path d="M32 10 L42 30 H35 V54 H29 V30 H22 Z" fill="#1864ab" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>`,
  });
}

/** Sector pointing downwind. Fixed 3 km length: a direction illustration, NOT a smoke model. */
export function downwindPolygon(o: { lat: number; lon: number }, windFrom: number): [number, number][] {
  const bearing = (windFrom + 180) % 360;
  const km = 3;
  const pts: [number, number][] = [[o.lat, o.lon]];
  for (let a = -20; a <= 20; a += 5) {
    const b = ((bearing + a) * Math.PI) / 180;
    const dLat = (km * Math.cos(b)) / 111;
    const dLon = (km * Math.sin(b)) / (111 * Math.cos((o.lat * Math.PI) / 180));
    pts.push([o.lat + dLat, o.lon + dLon]);
  }
  return pts;
}

/**
 * Leaflet keeps state on its DOM node, so re-running effects on the same node (React dev double-mount,
 * Cache Components re-activating a hidden page) throws "Map container is being reused".
 * We mount the map only while this component is active, on a fresh node each time (new key).
 */
function useFreshMountKey(): number {
  const [key, setKey] = useState(0);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setKey((k) => k + 1);
    return () => setKey(0);
  }, []);
  return key;
}

export default function PaiMap(p: MapProps) {
  const mountKey = useFreshMountKey();
  const theme = useResolvedTheme();
  const ink = theme === "dark" ? "#edf1f6" : "#1b2430";
  return (
    <div className={`map-box${p.tall ? " tall" : ""}${p.fill ? " fill" : ""}`} role="region" aria-label={p.label}>
      {mountKey > 0 && <MapContainer key={mountKey} center={[PAI_CENTER.lat, PAI_CENTER.lon]} zoom={11} minZoom={9} maxBounds={[[PAI_BBOX.south - 0.8, PAI_BBOX.west - 0.8], [PAI_BBOX.north + 0.8, PAI_BBOX.east + 0.8]]} style={{ height: "100%", width: "100%" }} scrollWheelZoom={false} zoomControl={false} preferCanvas>
        <AttributionPrefix />
        <TileLayer attribution='&copy; ผู้ร่วมจัดทำ <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" />
        <ZoomControl position="bottomright" />
        {p.farmland && p.showFarmland !== false && (
          <GeoJSON data={p.farmland} style={{ color: "#b45309", weight: 1, fillColor: "#f59e0b", fillOpacity: 0.22 }} onEachFeature={(f, layer) => layer.bindPopup(`พื้นที่เกษตร (ข้อมูลแผนที่ OSM)<br/>ประเภท: ${f.properties?.landuse || "ไม่ระบุ"}${f.properties?.crop ? `<br/>พืช: ${f.properties.crop}` : ""}<br/>ไม่ใช่ทะเบียนแปลงทางการ`)} />
        )}
        {p.boundary && <GeoJSON key={`b-${theme}`} data={p.boundary} style={{ color: ink, weight: 2.5, dashArray: "8 6", opacity: 0.75, fill: false }} interactive={false} />}
        {p.showHotspots !== false && p.hotspots?.map((h, i) => (
          <Marker key={i} position={[h.lat, h.lon]} icon={hotIcon} title="จุดความร้อนจากดาวเทียม" zIndexOffset={400}>
            <Popup>จุดความร้อน (ดาวเทียม {h.satellite})<br />ตรวจพบ: {formatThaiDateTime(h.acquiredAt)}<br />ความเชื่อมั่น: {h.confidence || "ไม่ระบุ"}<br />ไม่ได้ยืนยันว่าเป็นไฟจริง</Popup>
          </Marker>
        ))}
        {p.showWind !== false && p.wind && (
          <Marker position={[PAI_CENTER.lat, PAI_CENTER.lon]} icon={windIcon(p.wind.direction)} keyboard={false} interactive={false} zIndexOffset={-1000} />
        )}
        {p.sector && <Polygon positions={downwindPolygon(p.sector.origin, p.sector.windFrom)} pathOptions={{ color: "#1864ab", weight: 2, dashArray: "6 4", fillOpacity: 0.2 }} />}
        {p.picked && <CircleMarker center={[p.picked.lat, p.picked.lon]} radius={9} pathOptions={{ color: "#fff", weight: 3, fillColor: "#1864ab", fillOpacity: 1 }} />}
        {p.user && (
          <>
            <Circle center={[p.user.lat, p.user.lon]} radius={p.user.accuracy} pathOptions={{ color: "#1864ab", weight: 1, fillColor: "#1864ab", fillOpacity: 0.12 }} />
            <CircleMarker center={[p.user.lat, p.user.lon]} radius={8} pathOptions={{ color: "#fff", weight: 3, fillColor: "#1864ab", fillOpacity: 1 }}>
              <Popup>ตำแหน่งของคุณ<br />{p.user.lat.toFixed(5)}, {p.user.lon.toFixed(5)}<br />ความแม่นยำ ± {Math.round(p.user.accuracy)} ม.</Popup>
            </CircleMarker>
          </>
        )}
        {p.zones && <ZoneCluster zones={p.zones} onSelect={p.onZoneSelect} />}
        {p.showStations !== false && p.stations?.map((st) => (
          <Marker key={st.id} position={[st.lat, st.lon]} icon={stationIcon(st.test)} keyboard title={st.test ? "สถานีทดสอบ" : "สถานีวัดในพื้นที่"} zIndexOffset={600}>
            <Popup><strong>{st.name}</strong><br />{st.label}</Popup>
          </Marker>
        ))}
        <FlyToUser user={p.user} />
        <FlyToFocus focus={p.focus} />
        <FlyToSelected selected={p.selected} />
        <FitOnce points={p.fitTo} />
        <ClickHandler onPick={p.onPick} />
      </MapContainer>}
    </div>
  );
}
