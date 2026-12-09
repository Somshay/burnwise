import Link from "next/link";
import { Siren } from "lucide-react";
import CompletedLink from "./CompletedLink";
import Logo from "./Logo";
import ThemeToggle from "./ThemeToggle";

export default function AppHeader() {
  return (
    <header className="topbar glass">
      <Link href="/" className="brand">
        <Logo />
        <span>BurnWise</span>
        <small className="muted" style={{ fontWeight: 500, fontSize: "0.85rem" }}>อ.ปาย จ.แม่ฮ่องสอน</small>
      </Link>
      <div className="spacer" style={{ flex: 1 }} />
      <Link href="/report" className="icon-btn labelled">
        <Siren size={22} strokeWidth={1.75} aria-hidden="true" />
        <span>แจ้งไฟ</span>
      </Link>
      <CompletedLink />
      <ThemeToggle />
    </header>
  );
}
