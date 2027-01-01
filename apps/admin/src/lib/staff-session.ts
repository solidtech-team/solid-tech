import type { LucideIcon } from "lucide-react";
import {
  BarChart2Icon,
  ClipboardListIcon,
  LayoutGridIcon,
  PackageIcon,
  ShieldIcon,
  ShoppingBagIcon,
  ShoppingCartIcon,
  SlidersHorizontalIcon,
  TrendingUpIcon,
  UsersIcon,
} from "lucide-react";
import type { StaffRole, StaffSession } from "@solid-tech/api-client";
import { createContext, useContext } from "react";

// The signed-in staff member, from GET /api/v1/staff/session (the `_app` route loads it).
export type { StaffRole, StaffSession };

export type AdminNavPath =
  | "/"
  | "/pos"
  | "/orders"
  | "/products"
  | "/stock"
  | "/buying"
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

// The menu's four groups, set apart by space (DESIGN.md "Patterns > Admin shell").
// Arrivals/Suppliers live as tabs inside Stock; Staff lives as a tab inside Settings.
const ADMIN_NAV_GROUPS: readonly (readonly NavItem[])[] = [
  [
    { to: "/", label: "Overview", icon: LayoutGridIcon, exact: true },
    { to: "/pos", label: "Sell", icon: ShoppingCartIcon },
    { to: "/orders", label: "Orders", icon: ClipboardListIcon, showOrderCount: true },
  ],
  [
    { to: "/products", label: "Products", icon: PackageIcon },
    { to: "/stock", label: "Stock", icon: BarChart2Icon, matchPrefixes: ["/receipts"] },
    { to: "/buying", label: "Buying", icon: ShoppingBagIcon, adminOnly: true },
  ],
  [
    { to: "/customers", label: "Customers", icon: UsersIcon },
    { to: "/returns", label: "Warranty", icon: ShieldIcon },
  ],
  [
    { to: "/reports", label: "Reports", icon: TrendingUpIcon, adminOnly: true },
    {
      to: "/settings",
      label: "Settings",
      icon: SlidersHorizontalIcon,
      adminOnly: true,
      matchPrefixes: ["/staff", "/delivery-methods"],
    },
  ],
];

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

/** The menu for a role; a group with nothing the role may open is left out. */
export function getVisibleNavGroups(role: StaffRole): readonly (readonly NavItem[])[] {
  if (role === "admin") return ADMIN_NAV_GROUPS;
  return ADMIN_NAV_GROUPS.map((group) => group.filter((item) => !item.adminOnly)).filter(
    (group) => group.length > 0,
  );
}

const PHONE_PRIMARY_PATHS = new Set<AdminNavPath>(["/", "/pos", "/orders", "/stock"]);

// DESIGN.md "Layout > Admin": bottom tab bar with at most five items on phones
// (4 primary sections + "More" sheet for the remaining role-permitted sections).
export function splitPhoneNavItems(role: StaffRole): {
  primary: NavItem[];
  overflow: NavItem[];
} {
  const primary: NavItem[] = [];
  const overflow: NavItem[] = [];
  for (const item of getVisibleNavGroups(role).flat()) {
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
    prefix: "/products/new",
    section: {
      title: "Adding products",
      detail: "Ask an admin to add a new product to the catalog.",
    },
  },
  {
    prefix: "/stock/manual-changes",
    section: {
      title: "Manual changes",
      detail: "Ask an admin if you need to know who changed a variant's stock.",
    },
  },
  {
    prefix: "/buying",
    section: {
      title: "Buying",
      detail: "Ask an admin if a CNY top-up, China order or batch needs recording.",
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
  {
    prefix: "/delivery-methods",
    section: {
      title: "Delivery methods",
      detail: "Ask an admin if delivery fees, courier costs or transit rules need changing.",
    },
  },
];

export function getAdminOnlySection(pathname: string): AdminOnlySection | null {
  for (const entry of ADMIN_ONLY_ROUTES) {
    if (pathname === entry.prefix || pathname.startsWith(`${entry.prefix}/`)) {
      return entry.section;
    }
  }
  if (/^\/products\/[^/]+\/edit(?:\/|$)/.test(pathname)) {
    return {
      title: "Editing products",
      detail: "Ask an admin if a product needs changing.",
    };
  }
  return null;
}

// Outside a provider, a screen gets an employee with no name, so a missing provider hides
// admin-only parts instead of showing them.
export const StaffSessionContext = createContext<StaffSession>({
  id: 0,
  fullName: "",
  username: "",
  role: "employee",
  mustChangePassword: false,
});

export function useStaffSession(): StaffSession {
  return useContext(StaffSessionContext);
}
