"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Clapperboard, Compass, Upload } from "lucide-react";

const LINKS = [
  { href: "/", label: "Ask Canon", icon: Clapperboard },
  { href: "/upload", label: "Upload", icon: Upload },
  { href: "/explorer", label: "Explorer", icon: Compass },
];

export function AppNav({ demo }: { demo: boolean }) {
  const pathname = usePathname();

  return (
    <header className="border-b border-[var(--line)] bg-[#100e0b]/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-4 sm:px-6">
        <Link href="/" className="flex items-baseline gap-2">
          <span className="font-serif text-2xl tracking-tight text-[var(--amber)]">
            CanonGraph
          </span>
          <span className="hidden text-xs uppercase tracking-[0.2em] text-[var(--muted)] sm:inline">
            {demo ? "Live demo" : "Continuity"}
          </span>
        </Link>
        <nav className="flex items-center gap-1">
          {LINKS.filter((link) => !demo || link.href !== "/upload").map((link) => {
            const active = pathname === link.href;
            const Icon = link.icon;
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1.5 text-xs transition sm:gap-2 sm:px-3 sm:text-sm ${
                  active
                    ? "bg-[var(--amber)] text-[#1a140c]"
                    : "text-[var(--muted)] hover:bg-[#1d1914] hover:text-[var(--foreground)]"
                }`}
              >
                <Icon size={15} className="hidden sm:block" />
                {link.label}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
