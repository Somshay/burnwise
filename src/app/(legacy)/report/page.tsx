import type { Metadata } from "next";
import ReportView from "@/components/views/ReportView";

export const metadata: Metadata = { title: "แจ้งเหตุไฟ" };

export default function Page() {
  return <ReportView />;
}
