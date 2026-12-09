import DataKindBadge from "@/components/DataKindBadge";
import type { DataKind } from "@/lib/types";

/** Dashed badge for simulated / bench station data. */
export const TestBadge = () => <span className="badge sample">ทดสอบ</span>;
/** Dashed badge for the sample (non-official) burn criteria or plots. */
export const SampleBadge = ({ text = "เกณฑ์ตัวอย่าง" }: { text?: React.ReactNode }) => <span className="badge sample">{text}</span>;

/** Source kind, optional stale tag and time: the same row on every card and sheet. */
export function Meta({ kind, test, stale, time, extra, className = "" }: { kind?: DataKind; test?: boolean; stale?: boolean; time?: string; extra?: React.ReactNode; className?: string }) {
  return (
    <p className={`dcard-meta ${className}`}>
      {test ? <TestBadge /> : kind && <DataKindBadge kind={kind} />}
      {extra}
      {stale && <span className="badge stale">ข้อมูลเก่า</span>}
      {time && <span className="dcard-time">{time}</span>}
    </p>
  );
}
