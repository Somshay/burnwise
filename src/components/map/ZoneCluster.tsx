"use client";
import L from "leaflet";
import "leaflet.markercluster";
import "leaflet.markercluster/dist/MarkerCluster.css";
import { useEffect, useRef } from "react";
import { useMap } from "react-leaflet";
import type { Verdict } from "@/lib/evaluate";

export type ZonePin = { id: string; name: string; lat: number; lon: number; color: string; glyph: string; marked: boolean; verdict: Verdict; selected?: boolean };

const RING: Record<Verdict, string> = { suitable: "#1864ab", unsuitable: "#b42318", unknown: "#6b7280" };
type PinMarker = L.Marker & { verdict?: Verdict };

/** Groups nearby plots into neutral count circles with a ring showing the verdict mix; tapping zooms in until single plots show. */
export default function ZoneCluster({ zones, onSelect }: { zones: ZonePin[]; onSelect?: (id: string) => void }) {
  const map = useMap();
  const onSelectRef = useRef(onSelect);
  useEffect(() => { onSelectRef.current = onSelect; }, [onSelect]);

  useEffect(() => {
    const group = L.markerClusterGroup({
      maxClusterRadius: 70,
      showCoverageOnHover: false,
      zoomToBoundsOnClick: true,
      spiderfyOnMaxZoom: true,
      iconCreateFunction: (c) => {
        const kids = c.getAllChildMarkers() as PinMarker[];
        const n = kids.length;
        const count = (v: Verdict) => kids.filter((k) => k.verdict === v).length;
        const s = count("suitable"), x = count("unsuitable");
        const a = (s / n) * 100, b = ((s + x) / n) * 100;
        const size = Math.round(48 + Math.min(n, 30) * 0.8);
        const ring = `conic-gradient(${RING.suitable} 0 ${a}%, ${RING.unsuitable} ${a}% ${b}%, ${RING.unknown} ${b}% 100%)`;
        return L.divIcon({
          html: `<div class="zc" style="width:${size}px;height:${size}px;background:${ring}"><div class="zc-in"><span aria-hidden="true">${n}</span><span class="sr-only">กลุ่ม ${n} แปลง ไม่เหมาะสม ${x} แปลง แตะเพื่อขยาย</span></div>${x ? `<span class="zc-x" aria-hidden="true">✕${x}</span>` : ""}</div>`,
          className: "zone-cluster",
          iconSize: [size, size],
        });
      },
    });
    for (const z of zones) {
      const m = L.marker([z.lat, z.lon], {
        title: `${z.name}${z.marked ? " (คุณบันทึกว่าจะเผา)" : ""}`,
        icon: L.divIcon({ className: "zone-pin", html: `<span class="${z.marked ? "marked" : ""}${z.selected ? " sel" : ""}" style="background:${z.color}">${z.glyph}</span>`, iconSize: [48, 48] }),
        zIndexOffset: z.selected ? 1000 : 0,
      }) as PinMarker;
      m.verdict = z.verdict;
      m.on("click", () => onSelectRef.current?.(z.id));
      group.addLayer(m);
    }
    map.addLayer(group);
    return () => { map.removeLayer(group); };
  }, [map, zones]);

  return null;
}
