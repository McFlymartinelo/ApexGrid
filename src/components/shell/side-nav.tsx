"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { Brand } from "./brand";
import {
  ADMIN_NAV_ITEM,
  NAV_ITEMS,
  isActivePath,
  type NavItem,
} from "./nav-items";

export function SideNav({ showAdmin }: { showAdmin: boolean }) {
  const pathname = usePathname();
  const items: NavItem[] = showAdmin
    ? [...NAV_ITEMS, ADMIN_NAV_ITEM]
    : [...NAV_ITEMS];

  return (
    <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col justify-between border-r border-borderSubtle bg-[#0E1118] p-3 md:flex">
      <div>
        <div className="px-2 py-3">
          <Brand />
        </div>

        <nav aria-label="Navigation principale" className="mt-2 space-y-1.5">
          {items.map((item) => {
            const active = isActivePath(pathname, item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-touch items-center gap-3 rounded-xl px-3.5 py-2.5 text-xs font-bold transition ${
                  active
                    ? "bg-racingRed text-white shadow-lg shadow-racingRed/20"
                    : "text-textMuted hover:bg-surface hover:text-textMain"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="rounded-xl border border-borderSubtle bg-surface p-3 text-[11px] leading-relaxed">
        <span className="block font-mono font-bold text-telemetry">
          Architecture V1
        </span>
        <p className="mt-1 text-textMuted">
          Calcul déterministe en centièmes entiers. Zéro publicité, zéro
          tracking.
        </p>
      </div>
    </aside>
  );
}
