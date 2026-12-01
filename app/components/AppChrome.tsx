"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/", label: "Home", match: (path: string) => path === "/" },
  { href: "/gifts", label: "Gifts", match: (path: string) => path.startsWith("/gifts") },
  { href: "/explore", label: "Explore", match: (path: string) => path.startsWith("/explore") },
  { href: "/settings", label: "Settings", match: (path: string) => path.startsWith("/settings") },
];

function hideTabs(path: string) {
  return (
    path.startsWith("/login") ||
    path.startsWith("/auth") ||
    path.startsWith("/share") ||
    path.startsWith("/billing")
  );
}

function Icon({ name }: { name: string }) {
  const common = {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };

  if (name === "Home") {
    return (
      <svg {...common}>
        <path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1z" />
      </svg>
    );
  }
  if (name === "Gifts") {
    return (
      <svg {...common}>
        <rect x="3.5" y="10" width="17" height="10" rx="1.5" />
        <path d="M3.5 14h17M12 10v10M12 10c-1.8-2.6-4.8-3-6-1.2S8.2 11 12 10c3.8 1 5.2-1.4 6-3.2S13.8 7.4 12 10z" />
      </svg>
    );
  }
  if (name === "Explore") {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="8" />
        <path d="m14.8 9.2-1.3 4.3-4.3 1.3 1.3-4.3z" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 3.5v2.2M12 18.3v2.2M3.5 12h2.2M18.3 12h2.2M5.8 5.8l1.6 1.6M16.6 16.6l1.6 1.6M18.2 5.8l-1.6 1.6M7.4 16.6l-1.6 1.6" />
    </svg>
  );
}

export default function AppChrome({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "/";
  const showTabs = !hideTabs(pathname);

  return (
    <>
      {children}
      {showTabs && (
        <nav className="tabbar" aria-label="Primary">
          {TABS.map((tab) => {
            const active = tab.match(pathname);
            return (
              <Link key={tab.href} href={tab.href} data-active={active} aria-current={active ? "page" : undefined}>
                <Icon name={tab.label} />
                {tab.label}
              </Link>
            );
          })}
        </nav>
      )}
    </>
  );
}
