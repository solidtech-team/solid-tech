import type { LucideIcon } from "lucide-react";
import {
  BarChart2Icon,
  ClipboardListIcon,
  LayoutGridIcon,
  PackageIcon,
  ShieldIcon,
  ShoppingCartIcon,
  SlidersHorizontalIcon,
  TrendingUpIcon,
  UsersIcon,
} from "lucide-react";
import { createContext, useCallback, useContext, useSyncExternalStore } from "react";

export type StaffRole = "admin" | "employee";

export interface StaffSession {
  fullName: string;
  role: StaffRole;
}

export type AdminNavPath =
  | "/"
  | "/pos"
  | "/orders"
  | "/products"
  | "/stock"
  | "/customers"
  | "/returns"
  | "/reports"
  | "/settings";

export interface NavItem {
  to: AdminNavPath;
  label: string;
  icon: LucideIcon;
  adminOnly?: boolean;
  exact?: boolean;
  showOrderCount?: boolean;
  matchPrefixes?: readonly string[];
}

// Matches the Key Screens artboards (#6 Admin Overview, #59 Categories, #67 Employee menu).
// Arrivals/Suppliers live as tabs inside Stock; Staff lives as a tab inside Settings.
export const ADMIN_NAV_ITEMS: readonly NavItem[] = [
  { to: "/", label: "Overview", icon: LayoutGridIcon, exact: true },
  { to: "/pos", label: "Sell", icon: ShoppingCartIcon },
  { to: "/orders", label: "Orders", icon: ClipboardListIcon, showOrderCount: true },
  { to: "/products", label: "Products", icon: PackageIcon },
  { to: "/stock", label: "Stock", icon: BarChart2Icon, matchPrefixes: ["/receipts"] },
  { to: "/customers", label: "Customers", icon: UsersIcon },
  { to: "/returns", label: "Warranty", icon: ShieldIcon },
  { to: "/reports", label: "Reports", icon: TrendingUpIcon, adminOnly: true },
  {
    to: "/settings",
    label: "Settings",
    icon: SlidersHorizontalIcon,
    adminOnly: true,
    matchPrefixes: ["/staff"],
  },
] as const;

export function isNavItemActive(item: NavItem, pathname: string): boolean {
  if (item.exact) {
    return pathname === item.to;
  }
  if (pathname === item.to || pathname.startsWith(`${item.to}/`)) {
    return true;
  }
  return (
    item.matchPrefixes?.some(
      (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
    ) ?? false
  );
}

export function getVisibleNavItems(role: StaffRole): readonly NavItem[] {
  return role === "admin" ? ADMIN_NAV_ITEMS : ADMIN_NAV_ITEMS.filter((item) => !item.adminOnly);
}

const PHONE_PRIMARY_PATHS = new Set<AdminNavPath>(["/", "/pos", "/orders", "/stock"]);

// DESIGN.md "Layout > Admin": bottom tab bar with at most five items on phones
// (4 primary sections + "More" sheet for the remaining role-permitted sections).
export function splitPhoneNavItems(role: StaffRole): {
  primary: NavItem[];
  overflow: NavItem[];
} {
  const visible = getVisibleNavItems(role);
  const primary: NavItem[] = [];
  const overflow: NavItem[] = [];
  for (const item of visible) {
    if (PHONE_PRIMARY_PATHS.has(item.to)) primary.push(item);
    else overflow.push(item);
  }
  return { primary, overflow };
}

export function getStaffInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export interface AdminOnlySection {
  title: string;
  detail: string;
}

const ADMIN_ONLY_ROUTES: ReadonlyArray<{ prefix: string; section: AdminOnlySection }> = [
  {
    prefix: "/products/categories",
    section: {
      title: "Categories",
      detail: "Ask an admin if a category needs adding, renaming or archiving.",
    },
  },
  {
    prefix: "/reports",
    section: {
      title: "Reports",
      detail: "Ask an admin if you need a sales or profit report.",
    },
  },
  {
    prefix: "/settings",
    section: {
      title: "Settings",
      detail: "Ask an admin if a store rule or a staff account needs changing.",
    },
  },
  {
    prefix: "/staff",
    section: {
      title: "Staff",
      detail: "Ask an admin if a staff account needs adding or updating.",
    },
  },
];

export function getAdminOnlySection(pathname: string): AdminOnlySection | null {
  for (const entry of ADMIN_ONLY_ROUTES) {
    if (pathname === entry.prefix || pathname.startsWith(`${entry.prefix}/`)) {
      return entry.section;
    }
  }
  return null;
}

// Outside a provider, a screen gets the employee session, so a missing provider hides
// admin-only parts instead of showing them.
export const StaffSessionContext = createContext<StaffSession>({
  fullName: "Sophea",
  role: "employee",
});

export function useStaffSession(): StaffSession {
  return useContext(StaffSessionContext);
}

// Dev-only role switch until PLT-1 (#34) connects the real staff session.
const DEV_ROLE_STORAGE_KEY = "solid-tech-dev-role";
const devRoleListeners = new Set<() => void>();

export const DEV_SESSIONS: Record<StaffRole, StaffSession> = {
  admin: { fullName: "Sothcheat", role: "admin" },
  employee: { fullName: "Sophea", role: "employee" },
};

function readDevRole(): StaffRole {
  if (typeof window === "undefined") return "admin";
  return window.sessionStorage.getItem(DEV_ROLE_STORAGE_KEY) === "employee" ? "employee" : "admin";
}

function subscribeDevRole(listener: () => void) {
  devRoleListeners.add(listener);
  return () => devRoleListeners.delete(listener);
}

export function useDevStaffRole() {
  const role = useSyncExternalStore(subscribeDevRole, readDevRole, () => "admin" as StaffRole);
  const setRole = useCallback((next: StaffRole) => {
    window.sessionStorage.setItem(DEV_ROLE_STORAGE_KEY, next);
    for (const listener of devRoleListeners) listener();
  }, []);
  return { role, setRole, session: DEV_SESSIONS[role] };
}
