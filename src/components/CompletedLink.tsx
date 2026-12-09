"use client";
import Link from "next/link";
import { ClipboardCheck } from "lucide-react";
import { BURN_LOG_KEY, EMPTY_LOG, type BurnLog } from "@/lib/burnLog";
import { useLocalStore } from "@/lib/useLocalStore";

export default function CompletedLink() {
  const [log] = useLocalStore<BurnLog>(BURN_LOG_KEY, EMPTY_LOG);
  const n = log.records.length;
  return (
    <Link href="/completed" className="icon-btn labelled" aria-label={`เผาเสร็จ ${n} รายการ`}>
      <ClipboardCheck size={22} strokeWidth={1.75} aria-hidden="true" />
      <span aria-hidden="true">เผาเสร็จ</span>
      {n > 0 && <span className="count-badge" aria-hidden="true">{n}</span>}
    </Link>
  );
}
