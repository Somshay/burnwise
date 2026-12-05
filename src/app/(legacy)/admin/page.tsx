import type { Metadata } from "next";
import AdminView from "@/components/views/AdminView";

export const metadata: Metadata = { title: "ผู้ดูแลระบบ", robots: { index: false, follow: false } };

export default function Page() {
  return <AdminView />;
}
