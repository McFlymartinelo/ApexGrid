"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import {
  ADMIN_NAV_ITEM,
  NAV_ITEMS,
  isActivePath,
  type NavItem,
} from "./nav-items";

export function BottomNav({ showAdmin }: { showAdmin: boolean }) {
  const pathname = usePathname();
  const items: NavItem[] = showAdmin
    ? [...NAV_ITEMS, ADMIN_NAV_ITEM]
    : [...NAV_ITEMS];

  return (
    <nav
      aria-label="Navigation principale"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-borderSubtle bg-[#0E1118]/95 px-2 pb-[env(safe-area-inset-bottom)] pt-1.5 backdrop-blur-lg md:hidden"
    >
      <div
        className="grid gap-1"
        style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
      >
        {items.map((item) => {
          const active = isActivePath(pathname, item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`flex min-h-touch flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 transition ${
                active
                  ? "bg-racingRed/10 text-racingRedLight"
                  : "text-textMuted hover:text-textMain"
              }`}
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
              <span className="whitespace-nowrap text-[10px] font-bold leading-none">
                {item.shortLabel ?? item.label}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
