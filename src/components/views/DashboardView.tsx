"use client";
import { RefreshCw } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import DataKindBadge from "@/components/DataKindBadge";
import { compassThai, dayWord, formatClock, formatNumber } from "@/lib/format";
import { TIMEZONE } from "@/lib/config";
import { STATION_STALE_MIN } from "@/lib/criteria";
import { STALE_MS } from "@/lib/config";
import { isStale, useApi, useNow } from "@/lib/useApi";
import type { useEnvData } from "@/lib/useEnvData";
import type { ApiResult, DataKind, Station, StationSeries } from "@/lib/types";

type Env = ReturnType<typeof useEnvData>;
const AUTO_REFRESH_MS = 10 * 60_000;

/** "14:05 น." today, otherwise "4 ธ.ค. 14:15 น." (year only when it is not this year). */
function when(iso: string | undefined, now: number): string {
  if (!iso) return "ไม่ทราบเวลา";
  if (!now || dayWord(iso, now) === "วันนี้") return `${formatClock(iso)} น.`;
  const sameYear = new Date(iso).getFullYear() === new Date(now).getFullYear();
  const day = new Intl.DateTimeFormat("th-TH", { timeZone: TIMEZONE, day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) }).format(new Date(iso));
  return `${day} ${formatClock(iso)} น.`;
}

const WIDE = "(min-width: 1024px)";
function useWide(): boolean {
  return useSyncExternalStore(
    (cb) => { const m = window.matchMedia(WIDE); m.addEventListener("change", cb); return () => m.removeEventListener("change", cb); },
    () => window.matchMedia(WIDE).matches,
    () => false,
  );
}

const TestBadge = () => <span className="badge sample">ทดสอบ</span>;

const failed = (a: { networkError?: boolean; result?: ApiResult<unknown> }) => Boolean(a.networkError || a.result?.status === "error");

function Meta({ kind, test, stale, time }: { kind?: DataKind; test?: boolean; stale?: boolean; time?: string }) {
  return (
    <p className="dcard-meta">
      {test ? <TestBadge /> : kind && <DataKindBadge kind={kind} />}
      {stale && <span className="badge stale">ข้อมูลเก่า</span>}
      {time && <span className="dcard-time">{time}</span>}
    </p>
  );
}

function Card({ id, title, className = "", badge, children }: { id: string; title: string; className?: string; badge?: ReactNode; children: ReactNode }) {
  return (
    <article className={`panel glass dcard ${className}`} aria-labelledby={id}>
      <h3 className="dcard-title" id={id}>{title}{badge}</h3>
      {children}
    </article>
  );
}

function State({ children }: { children: ReactNode }) {
  return <p className="dcard-state">{children}</p>;
}

function Failed({ retry, text = "โหลดไม่สำเร็จ" }: { retry: () => void; text?: string }) {
  return <State>{text} <button type="button" className="link-btn" onClick={retry}>ลองใหม่</button></State>;
}

function Value({ n, digits = 0, unit, srUnit, stale, size = "md", accent }: { n: number; digits?: number; unit: string; srUnit: string; stale?: boolean; size?: "lg" | "md"; accent?: boolean }) {
  return (
    <p className={`dval ${size}${stale ? " is-stale" : ""}${accent ? " is-accent" : ""}`}>
      {formatNumber(n, digits)}<small aria-hidden="true">{unit}</small><span className="sr-only">{srUnit}</span>
    </p>
  );
}

/** Arrow pointing where the air (and smoke) goes: wind FROM `deg` blows toward deg + 180. */
function Arrow({ deg, calm, size }: { deg: number; calm?: boolean; size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="strip-arrow" style={{ opacity: calm ? 0.35 : 1 }}>
      <g transform={`rotate(${(deg + 180) % 360} 12 12)`}>
        <path d="M12 21V4M6 10l6-6 6 6" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  );
}

function Compass({ deg, calm }: { deg: number; calm: boolean }) {
  return (
    <svg className="compass" width="88" height="88" viewBox="0 0 100 100" aria-hidden="true">
      <circle cx="50" cy="50" r="44" fill="none" stroke="var(--border)" strokeWidth="2" />
      {[0, 90, 180, 270].map((a) => <line key={a} x1="50" y1="6" x2="50" y2="13" stroke="var(--ink-soft)" strokeWidth="2" transform={`rotate(${a} 50 50)`} />)}
      <text x="50" y="27" textAnchor="middle" fontSize="13" fill="var(--ink-soft)">น</text>
      <g transform={`rotate(${(deg + 180) % 360} 50 50)`} opacity={calm ? 0.35 : 1}>
        <path d="M50 80V24M38 36l12-12 12 12" fill="none" stroke="var(--accent)" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  );
}

const windWord = (s: number) => (s < 2 ? "ลมนิ่ง" : s < 12 ? "ลมอ่อน" : s < 29 ? "ลมปานกลาง" : "ลมแรง");
const humidWord = (h: number) => (h < 40 ? "อากาศแห้ง" : h <= 70 ? "ปกติ" : "ชื้น");

// Thai PCD AQI PM2.5 bands, for reading convenience only (PCD uses a 24 h average; colours avoid green on purpose).
const BANDS = [
  { max: 15, label: "ดีมาก", cls: "b1" },
  { max: 25, label: "ดี", cls: "b2" },
  { max: 37.5, label: "ปานกลาง", cls: "b3" },
  { max: 75, label: "เริ่มมีผลต่อสุขภาพ", cls: "b4" },
  { max: Infinity, label: "มีผลต่อสุขภาพ", cls: "b5" },
] as const;
const SEG_WIDTHS = [15, 10, 12.5, 37.5, 25];
const TICKS = [0, 15, 25, 37.5, 75];
const bandOf = (v: number) => BANDS.find((b) => v <= b.max) ?? BANDS[4];
const PM_NOTE = "ระดับอ้างอิงเกณฑ์ดัชนีคุณภาพอากาศของกรมควบคุมมลพิษ ซึ่งใช้ค่าเฉลี่ย 24 ชั่วโมง ส่วนค่านี้เป็นค่ารายชั่วโมงจากแบบจำลอง CAMS จึงใช้เทียบคร่าว ๆ เท่านั้น";

function PmBar({ v }: { v: number }) {
  return (
    <div className="pm-scale" aria-hidden="true">
      <div className="pm-marker" style={{ left: `${Math.min(Math.max(v, 0), 100)}%` }} />
      <div className="pm-bar">{BANDS.map((b, i) => <span key={b.cls} className={b.cls} style={{ flexGrow: SEG_WIDTHS[i] }} />)}</div>
      <div className="pm-ticks">{TICKS.map((t) => <span key={t} style={{ left: `${t}%` }}>{t}</span>)}</div>
    </div>
  );
}

function Sparkline({ values }: { values: number[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(300);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(120, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const min = Math.min(...values), max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => [6 + (i / (values.length - 1)) * (w - 12), 42 - ((v - min) / span) * 36] as const);
  const last = pts[pts.length - 1];
  return (
    <div className="spark" ref={ref}>
      <p className="dcard-sub">PM2.5 ย้อนหลัง 24 ชม.</p>
      <svg viewBox={`0 0 ${w} 48`} width="100%" height="48" role="img"
        aria-label={`PM2.5 24 ชั่วโมงล่าสุด ต่ำสุด ${formatNumber(min, 1)} สูงสุด ${formatNumber(max, 1)} ล่าสุด ${formatNumber(values[values.length - 1], 1)}`}>
        <polyline points={pts.map((p) => p.join(",")).join(" ")} fill="none" stroke="var(--info)" strokeWidth="2" strokeLinejoin="round" />
        <circle cx={last[0]} cy={last[1]} r="4" fill="var(--info)" stroke="var(--surface-solid)" strokeWidth="2" />
      </svg>
      <p className="spark-ends" aria-hidden="true"><span>ต่ำสุด {formatNumber(min, 1)}</span><span>สูงสุด {formatNumber(max, 1)}</span></p>
    </div>
  );
}

function StationCard({ st, now, kind, series }: { st: Station; now: number; kind?: DataKind; series?: StationSeries }) {
  const stale = isStale(st.observedAt, now, STATION_STALE_MIN * 60_000);
  const pm = (series?.points ?? []).map((p) => p.pm25).filter((v): v is number => typeof v === "number");
  const cell = (label: string, v: number | undefined, digits: number, unit: string, sr: string) => (
    <div className="mini">
      <span className="mini-label">{label}</span>
      {v === undefined
        ? <span className="mini-val muted">–<span className="sr-only">ไม่มีค่า</span></span>
        : <span className="mini-val">{formatNumber(v, digits)}<small aria-hidden="true">{unit}</small><span className="sr-only">{sr}</span></span>}
    </div>
  );
  return (
    <Card id={`dash-st-${st.id}`} title="สถานีวัดในพื้นที่" className="span2"
      badge={st.isTest ? <TestBadge /> : undefined}>
      {st.isTest && <p className="test-line">ข้อมูลทดสอบ ไม่ใช่ค่าจริง ไม่ใช้ตัดสินการเผา</p>}
      {stale ? (
        <State>สถานียังไม่ส่งข้อมูลใหม่<br /><span className="state-sub">ส่งล่าสุด {when(st.observedAt, now)}</span></State>
      ) : (
        <>
          <div className="mini-row">
            {cell("PM2.5", st.pm25, 1, "µg/m³", "ไมโครกรัมต่อลูกบาศก์เมตร")}
            {cell("ความชื้น", st.humidity, 0, "%", "เปอร์เซ็นต์")}
            {cell("อุณหภูมิ", st.temperature, 1, "°C", "องศาเซลเซียส")}
          </div>
          {pm.length >= 6 && <Sparkline values={pm} />}
        </>
      )}
      <Meta kind={kind} test={st.isTest} stale={stale} time={stale ? undefined : when(st.observedAt, now)} />
    </Card>
  );
}

export default function DashboardView({ env }: { env: Env }) {
  const { weather, air, hotspots, stations } = env;
  const now = useNow();
  const wide = useWide();
  const [manual, setManual] = useState(false);

  const w = weather.result?.status === "ok" ? weather.result.data : undefined;
  const cur = w?.current;
  const a = air.result?.status === "ok" ? air.result.data : undefined;
  const hs = hotspots.result;
  const stList = stations.result?.status === "ok" ? stations.result.data?.stations ?? [] : [];
  const anyFresh = stList.some((st) => !isStale(st.observedAt, now, STATION_STALE_MIN * 60_000));
  const series = useApi<StationSeries>(anyFresh ? "/api/station-series?hours=24" : null);

  const results = [weather.result, air.result, hotspots.result, stations.result].filter(Boolean) as ApiResult<unknown>[];
  const newest = results.map((r) => r.fetchedAt).sort().at(-1);
  const anyFailed = [weather, air, hotspots, stations].some(failed);

  // Auto-refresh every 10 min while the page is visible, and when it comes back after 10 min away.
  const newestRef = useRef(newest);
  useEffect(() => { newestRef.current = newest; }, [newest]);
  const refresh = env.refresh;
  useEffect(() => {
    const tooOld = () => !newestRef.current || Date.now() - new Date(newestRef.current).getTime() > AUTO_REFRESH_MS;
    const id = setInterval(() => { if (document.visibilityState === "visible") refresh(); }, AUTO_REFRESH_MS);
    const onVis = () => { if (document.visibilityState === "visible" && tooOld()) refresh(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", onVis); };
  }, [refresh]);

  const wStale = isStale(cur?.time, now, STALE_MS.weather);
  const aStale = isStale(a?.time, now, STALE_MS.air);
  const calm = cur ? cur.windSpeed < 2 : false;
  const strip = cur && now
    ? (w?.hourly ?? []).filter((h) => new Date(h.time).getTime() > now).filter((_, i) => i % 2 === 0).slice(0, 6)
    : [];
  const weatherState = (n: () => ReactNode) =>
    cur ? n() : failed(weather) ? <Failed retry={weather.refresh} /> : weather.loading ? <State>กำลังโหลด…</State> : <State>ยังไม่มีค่าในขณะนี้</State>;
  const weatherMeta = cur && <Meta kind={weather.result?.source.kind} stale={wStale} time={when(cur.time, now)} />;

  const hsList = hs?.status === "ok" ? hs.data?.hotspots ?? [] : null;
  const hsLatest = hsList && hsList.length ? hsList.map((h) => h.acquiredAt).sort().at(-1) : undefined;

  const windCard = (
        <Card id="dash-wind" title="ลม" className="span2 wind-card">
          {weatherState(() => cur && (
            <>
              <div className="wind-main">
                <Compass deg={cur.windDirection} calm={calm} />
                <div>
                  <div className="dval-row">
                    <Value n={cur.windSpeed} digits={1} unit="กม./ชม." srUnit="กิโลเมตรต่อชั่วโมง" stale={wStale} size="lg" />
                    <span className="level plain">{windWord(cur.windSpeed)}</span>
                  </div>
                  {calm ? (
                    <p className="wind-text">ลมเกือบนิ่ง ทิศทางลมไม่แน่นอน ควันอาจลอยค้างในพื้นที่</p>
                  ) : (
                    <p className="wind-text">ลมพัดมาจาก <strong>ทิศ{compassThai(cur.windDirection)}</strong><br />ควันจะลอยไปทาง <strong>ทิศ{compassThai(cur.windDirection + 180)}</strong></p>
                  )}
                </div>
              </div>
              {strip.length >= 3 && (
                <div className="wind-next">
                  <p className="dcard-sub">12 ชั่วโมงข้างหน้า (พยากรณ์ · กม./ชม.)</p>
                  <ol className="wind-strip">
                    {strip.map((h) => (
                      <li key={h.time} aria-label={`${formatClock(h.time)} ลมจากทิศ${compassThai(h.windDirection)} ${Math.round(h.windSpeed)} กิโลเมตรต่อชั่วโมง`}>
                        <span className="ws-time" aria-hidden="true">{formatClock(h.time)}</span>
                        <Arrow deg={h.windDirection} calm={h.windSpeed < 2} size={22} />
                        <span className="ws-speed" aria-hidden="true">{Math.round(h.windSpeed)}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </>
          ))}
          {weatherMeta}
        </Card>
  );
  const pmCard = (
        <Card id="dash-pm" title="ฝุ่น PM2.5" className="span2">
          {a && typeof a.pm25 === "number" ? (
            <>
              <div className="dval-row">
                <Value n={a.pm25} digits={1} unit="µg/m³" srUnit="ไมโครกรัมต่อลูกบาศก์เมตร" stale={aStale} size="lg" />
                <span className={`level ${bandOf(a.pm25).cls}`}>{bandOf(a.pm25).label}</span>
              </div>
              <PmBar v={a.pm25} />
              <p className="dcard-sub">ระดับเทียบเกณฑ์ คพ. เพื่ออ่านง่ายเท่านั้น</p>
            </>
          ) : a ? <State>ยังไม่มีค่าในขณะนี้</State>
            : failed(air) ? <Failed retry={air.refresh} /> : <State>กำลังโหลด…</State>}
          {a && <Meta kind={air.result?.source.kind} stale={aStale} time={when(a.time, now)} />}
        </Card>
  );
  const pairCards = (
        <div className="dash-pair">
        <Card id="dash-rh" title="ความชื้นในอากาศ">
          {weatherState(() => cur && (
            <>
              <Value n={cur.humidity} unit="%" srUnit="เปอร์เซ็นต์" stale={wStale} />
              <p className="dcard-word">{humidWord(cur.humidity)}</p>
            </>
          ))}
          {weatherMeta}
        </Card>

        <Card id="dash-temp" title="อุณหภูมิ">
          {weatherState(() => cur && <Value n={cur.temperature} digits={1} unit="°C" srUnit="องศาเซลเซียส" stale={wStale} />)}
          {weatherMeta}
        </Card>
        </div>
  );
  const hotCard = (
        <Card id="dash-hot" title="จุดความร้อนจากดาวเทียม" className="span2">
          {hsList ? (
            hsList.length > 0 ? (
              <>
                <Value n={hsList.length} unit="จุด" srUnit="จุด" size="lg" accent />
                <p className="dcard-word">ใน 24 ชั่วโมงที่ผ่านมา{hsLatest && <><br />พบล่าสุด {when(hsLatest, now)}</>}</p>
              </>
            ) : (
              <>
                <Value n={0} unit="จุด" srUnit="จุด" size="lg" />
                <p className="dcard-word">ไม่พบใน 24 ชั่วโมงที่ผ่านมา</p>
              </>
            )
          ) : hs?.status === "not_configured" ? <State>ยังไม่ได้เชื่อมต่อข้อมูลดาวเทียม</State>
            : failed(hotspots) ? <Failed retry={hotspots.refresh} /> : <State>กำลังโหลด…</State>}
          {hsList && <Meta kind={hs?.source.kind} time={`ตรวจเมื่อ ${when(hs?.fetchedAt, now)}`} />}
        </Card>
  );
  const stationCards = (
        <>
        {failed(stations) && (
          <Card id="dash-st-err" title="สถานีวัดในพื้นที่" className="span2"><Failed retry={stations.refresh} text="โหลดข้อมูลสถานีไม่สำเร็จ" /></Card>
        )}
        {stList.map((st) => (
          <StationCard key={st.id} st={st} now={now} kind={stations.result?.source.kind}
            series={series.result?.status === "ok" && series.result.data?.station.id === st.id ? series.result.data : undefined} />
        ))}
        </>
  );

  return (
    <section className="dash" aria-labelledby="dash-title">
      <header className="dash-head">
        <div>
          <h2 id="dash-title">สภาพอากาศตอนนี้</h2>
          <p className="dash-sub">
            อ.ปาย จ.แม่ฮ่องสอน · {env.loading ? "กำลังโหลด…" : newest ? `อัปเดต ${when(newest, now)}` : "ยังไม่ได้โหลด"}
            {anyFailed && !env.loading && <span className="dash-fail"> · บางรายการโหลดไม่สำเร็จ</span>}
          </p>
        </div>
        <button type="button" className="dash-refresh" onClick={() => { setManual(true); env.refresh(); }} disabled={env.loading} aria-busy={env.loading}>
          <RefreshCw size={20} strokeWidth={1.75} aria-hidden="true" className={env.loading ? "spin" : undefined} />โหลดใหม่
        </button>
      </header>
      <p className="dash-note">ข้อมูลประกอบการตัดสินใจ ไม่ใช่การอนุญาตให้เผา</p>
      <p className="sr-only" aria-live="polite">{manual && !env.loading && newest ? `อัปเดตข้อมูลแล้ว ${when(newest, now)}` : ""}</p>

      <div className="dash-grid">
        {wide ? (
          <>
            <div className="dash-col">{windCard}{hotCard}</div>
            <div className="dash-col">{pmCard}{pairCards}{stationCards}</div>
          </>
        ) : <>{windCard}{pmCard}{pairCards}{hotCard}{stationCards}</>}

        <details className="panel glass dash-details span-all">
          <summary>ดูรายละเอียดเพิ่มเติม</summary>
          <dl>
            {cur && <>
              <dt>ความกดอากาศที่พื้น</dt>
              <dd>{formatNumber(cur.pressure, 1)} hPa <Meta kind={weather.result?.source.kind} stale={wStale} time={when(cur.time, now)} /><small>วัดที่ระดับพื้นที่ ไม่ใช่ระดับน้ำทะเล</small></dd>
              <dt>ทิศลม (องศา)</dt>
              <dd>{Math.round(cur.windDirection)}° (ลมพัดมาจาก)</dd>
            </>}
            {stList.map((st) => {
              const stale = isStale(st.observedAt, now, STATION_STALE_MIN * 60_000);
              const tag = st.isTest ? " (ทดสอบ)" : "";
              const meta = <Meta kind={stations.result?.source.kind} test={st.isTest} time={when(st.observedAt, now)} />;
              return (
                <div key={st.id} className="dl-group">
                  {stale ? (
                    <><dt>สถานี{tag}</dt><dd>ไม่มีข้อมูลใหม่ · ส่งล่าสุด {when(st.observedAt, now)}</dd></>
                  ) : (
                    <>
                      {st.battery !== undefined && <><dt>แบตเตอรี่สถานี{tag}</dt><dd>{Math.round(st.battery)}% {meta}</dd></>}
                      {st.pressure !== undefined && <><dt>ความกดอากาศที่สถานี{tag}</dt><dd>{formatNumber(st.pressure, 1)} hPa {meta}</dd></>}
                    </>
                  )}
                </div>
              );
            })}
            <dt>หมายเหตุ PM2.5</dt>
            <dd>{PM_NOTE}</dd>
            {hs?.status === "ok" && hs.data && <><dt>ช่วงเวลาจุดความร้อน</dt><dd>{hs.data.windowNote}</dd></>}
            <dt>แหล่งข้อมูล</dt>
            <dd>
              <ul className="src-list">
                {results.map((r) => {
                  const isStation = r === stations.result;
                  const name = isStation ? "สถานีวัดในพื้นที่" : r.source.name;
                  return (
                    <li key={r.source.name}>
                      {r.source.url ? <a href={r.source.url} target="_blank" rel="noreferrer">{name}</a> : name}{" "}
                      {isStation && r.source.kind === "sample" ? <TestBadge /> : <DataKindBadge kind={r.source.kind} />} <span className="muted">ดึงข้อมูล {when(r.fetchedAt, now)}</span>
                    </li>
                  );
                })}
              </ul>
            </dd>
          </dl>
        </details>
      </div>
    </section>
  );
}
