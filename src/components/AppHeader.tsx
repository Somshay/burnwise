import Link from "next/link";
import { Siren } from "lucide-react";
import CompletedLink from "./CompletedLink";
import Logo from "./Logo";
import ThemeToggle from "./ThemeToggle";

export default function AppHeader() {
  return (
    <header className="topbar glass">
      <div className="brand" aria-label="BurnWise">
        <Logo />
        <span>BurnWise</span>
        <small className="muted" style={{ fontWeight: 500, fontSize: "0.85rem" }}>อ.ปาย จ.แม่ฮ่องสอน</small>
      </div>
      <div className="spacer" style={{ flex: 1 }} />
      <Link href="/report" className="icon-btn" data-tip="รายงานเหตุไฟ" aria-label="รายงานเหตุไฟ">
        <Siren size={22} strokeWidth={1.75} aria-hidden="true" />
      </Link>
      <CompletedLink />
      <ThemeToggle />
    </header>
  );
}
