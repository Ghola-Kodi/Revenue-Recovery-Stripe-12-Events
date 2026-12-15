import Link from "next/link";

const links = [
  { href: "/", label: "Email demo" },
  { href: "/system", label: "System" },
  { href: "/flow", label: "Dunning flow" },
  { href: "/architecture", label: "Architecture" },
  { href: "/case-study", label: "Case study" },
  { href: "/security", label: "Security" },
];

export function DemoNav() {
  return (
    <header className="demo-header">
      <Link href="/" className="brand" aria-label="RevEng demo home">
        <span className="brand-mark">r</span>
        <span>reveng<span className="brand-muted"> / recovery</span></span>
      </Link>
      <nav className="demo-nav" aria-label="Main navigation">
        {links.map((link) => (
          <Link href={link.href} key={link.href}>{link.label}</Link>
        ))}
      </nav>
      <span className="demo-mode"><span className="demo-dot" /> demo mode</span>
    </header>
  );
}
