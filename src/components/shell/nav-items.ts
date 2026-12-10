import {
  ClipboardList,
  Flag,
  Gamepad2,
  Settings,
  Trophy,
  Users,
  type LucideIcon,
} from "lucide-react";

export type NavItem = {
  href: string;
  label: string;
  /** Compact label for the mobile bottom bar. */
  shortLabel?: string;
  icon: LucideIcon;
};

export const NAV_ITEMS: readonly NavItem[] = [
  { href: "/gp", label: "Week-end GP", shortLabel: "Week-end", icon: Flag },
  { href: "/grid", label: "Ma Grille", shortLabel: "Grille", icon: ClipboardList },
  { href: "/leagues", label: "Ligues", icon: Users },
  { href: "/calendar", label: "Saison", shortLabel: "Saison", icon: Trophy },
  { href: "/games", label: "Jeux", icon: Gamepad2 },
];

export const ADMIN_NAV_ITEM: NavItem = {
  href: "/admin",
  label: "Admin",
  icon: Settings,
};

export function isActivePath(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}
