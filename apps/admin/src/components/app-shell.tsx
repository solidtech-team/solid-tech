import { BrandMark } from "@solid-tech/ui/components/brand-mark";
import { Button } from "@solid-tech/ui/components/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@solid-tech/ui/components/sheet";
import { Link, useRouterState } from "@tanstack/react-router";
import { EllipsisIcon, LogOutIcon, MoonIcon, SunIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { AdminOnlyGuard } from "@/components/admin-only-guard";
import {
  getAdminOnlySection,
  getStaffInitials,
  getVisibleNavItems,
  isNavItemActive,
  splitPhoneNavItems,
  StaffSessionContext,
  type StaffRole,
  type StaffSession,
} from "@/lib/staff-session";
import { useTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";

export interface DevRoleSwitchProps {
  role: StaffRole;
  onChange: (role: StaffRole) => void;
}

export interface AppShellProps {
  session: StaffSession;
  pendingOrdersCount?: number;
  onSignOut?: () => void;
  devRoleSwitch?: DevRoleSwitchProps;
  children: ReactNode;
}

export function AppShell({
  session,
  pendingOrdersCount = 0,
  onSignOut,
  devRoleSwitch,
  children,
}: AppShellProps) {
  const { theme, setTheme } = useTheme();
  const [moreOpen, setMoreOpen] = useState(false);
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const isAdmin = session.role === "admin";
  const navItems = getVisibleNavItems(session.role);
  const { primary: phoneTabs, overflow: phoneOverflow } = splitPhoneNavItems(session.role);
  const roleLabel = isAdmin ? "Admin" : "Employee";
  const shellSubtitle = isAdmin ? "Admin" : "Staff";
  const initials = getStaffInitials(session.fullName);
  const blockedSection = isAdmin ? null : getAdminOnlySection(pathname);
  const isPos = pathname === "/pos" || pathname.startsWith("/pos/");
  const isOverflowActive =
    phoneOverflow.some((item) => isNavItemActive(item, pathname)) || pathname === "/design-system";

  const toggleTheme = () => setTheme(theme === "dark" ? "light" : "dark");
  const themeLabel = theme === "dark" ? "Use the light theme" : "Use the dark theme";

  return (
    <StaffSessionContext.Provider value={session}>
      <div className="flex min-h-screen bg-surface-sunken text-ink">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:type-label focus:text-on-primary"
        >
          Skip to main content
        </a>

        {/* Laptop sidebar (DESIGN.md "Screen patterns > Admin shell") */}
        <nav
          aria-label={shellSubtitle}
          className="hidden w-55 shrink-0 flex-col gap-4 border-r border-line bg-surface px-3 py-4 md:sticky md:top-0 md:flex md:h-screen md:overflow-y-auto"
        >
          <div className="flex items-center gap-2 px-1">
            <Link
              to="/"
              className="flex min-w-0 flex-1 items-center gap-3 rounded-md py-1 text-ink no-underline"
            >
              <BrandMark />
              <span className="flex min-w-0 flex-col">
                <span translate="no" className="truncate type-label text-ink">
                  Solid Tech
                </span>
                <span className="truncate type-caption text-ink-muted">{shellSubtitle}</span>
              </span>
            </Link>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={themeLabel}
              onClick={toggleTheme}
            >
              {theme === "dark" ? <SunIcon strokeWidth={2} /> : <MoonIcon strokeWidth={2} />}
            </Button>
          </div>

          <ul className="flex flex-col gap-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = isNavItemActive(item, pathname);
              const showCount = item.showOrderCount && pendingOrdersCount > 0;
              return (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    activeOptions={item.exact ? { exact: true } : undefined}
                    inactiveProps={active ? { "aria-current": "page" } : undefined}
                    className={cn(
                      "flex min-h-tap-target items-center gap-3 rounded-md px-3 type-label no-underline transition-control",
                      active ? "bg-primary-soft text-primary" : "text-ink hover:bg-surface-sunken",
                    )}
                  >
                    <Icon className="size-6 shrink-0" strokeWidth={2} aria-hidden="true" />
                    <span className="truncate">{item.label}</span>
                    {showCount && (
                      <>
                        <span
                          aria-hidden="true"
                          className="ml-auto inline-grid min-w-5 place-items-center rounded-full bg-primary px-1 type-caption-strong text-on-primary tabular-nums"
                        >
                          {pendingOrdersCount}
                        </span>
                        <span className="sr-only">{pendingOrdersCount} orders to handle</span>
                      </>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>

          <div className="mt-auto flex flex-col gap-2">
            {import.meta.env.DEV && (
              <div className="flex flex-col gap-2">
                {devRoleSwitch && <DevRoleSwitch {...devRoleSwitch} />}
                <Link
                  to="/design-system"
                  className="flex min-h-tap-target items-center rounded-md px-3 type-caption text-ink-muted no-underline transition-control"
                  activeProps={{ className: "bg-primary-soft text-primary" }}
                  inactiveProps={{ className: "hover:bg-surface-sunken hover:text-ink" }}
                >
                  Design system
                </Link>
              </div>
            )}

            <div className="flex items-center gap-3 border-t border-line px-2 pt-3 pb-1">
              <span
                aria-hidden="true"
                className="grid size-9 shrink-0 place-items-center rounded-md bg-shelf type-label text-primary"
              >
                {initials}
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate type-label text-ink">{session.fullName}</span>
                <span className="truncate type-caption text-ink-muted">{roleLabel}</span>
              </span>
              {onSignOut && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Sign out"
                  onClick={onSignOut}
                >
                  <LogOutIcon strokeWidth={2} />
                </Button>
              )}
            </div>
          </div>
        </nav>

        <main
          id="main-content"
          className={cn(
            "flex min-w-0 flex-1 flex-col p-4 pb-tabbar md:p-8",
            isPos && "light bg-surface-sunken text-ink",
          )}
        >
          {blockedSection ? (
            <AdminOnlyGuard section={blockedSection} staffName={session.fullName} />
          ) : (
            children
          )}
        </main>

        {/* Phone bottom tab bar (max 5 items: 4 primary + More sheet) */}
        <nav
          aria-label={shellSubtitle}
          className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface pb-safe md:hidden"
        >
          <ul className="grid grid-cols-5">
            {phoneTabs.map((item) => {
              const Icon = item.icon;
              const active = isNavItemActive(item, pathname);
              const showCount = item.showOrderCount && pendingOrdersCount > 0;
              return (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    activeOptions={item.exact ? { exact: true } : undefined}
                    inactiveProps={active ? { "aria-current": "page" } : undefined}
                    className={cn(
                      "relative flex min-h-topbar flex-col items-center justify-center gap-1 px-1 py-2 type-caption no-underline transition-control active:scale-96",
                      active ? "font-semibold text-primary" : "text-ink-muted hover:text-ink",
                    )}
                  >
                    <span className="relative">
                      <Icon className="size-5" strokeWidth={2} aria-hidden="true" />
                      {showCount && (
                        <span
                          aria-hidden="true"
                          className="absolute -top-2 -right-3 inline-grid min-w-5 place-items-center rounded-full bg-primary px-1 type-caption-strong text-on-primary tabular-nums"
                        >
                          {pendingOrdersCount}
                        </span>
                      )}
                    </span>
                    <span className="truncate">{item.label}</span>
                    {showCount && (
                      <span className="sr-only">{pendingOrdersCount} orders to handle</span>
                    )}
                  </Link>
                </li>
              );
            })}
            <li>
              <button
                type="button"
                aria-expanded={moreOpen}
                aria-haspopup="dialog"
                onClick={() => setMoreOpen(true)}
                className={cn(
                  "flex min-h-topbar w-full cursor-pointer flex-col items-center justify-center gap-1 px-1 py-2 type-caption transition-control active:scale-96",
                  isOverflowActive ? "font-semibold text-primary" : "text-ink-muted hover:text-ink",
                )}
              >
                <EllipsisIcon className="size-5" strokeWidth={2} aria-hidden="true" />
                <span>More</span>
              </button>
            </li>
          </ul>
        </nav>

        <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
          <SheetContent side="bottom" className="md:hidden">
            <SheetHeader>
              <div className="flex items-center gap-3">
                <BrandMark />
                <div className="flex min-w-0 flex-col">
                  <SheetTitle translate="no">Solid Tech</SheetTitle>
                  <span className="type-caption text-ink-muted">{shellSubtitle}</span>
                </div>
              </div>
            </SheetHeader>

            <div className="flex flex-col gap-4 overflow-y-auto overscroll-contain p-4">
              <ul className="flex flex-col gap-1">
                {phoneOverflow.map((item) => {
                  const Icon = item.icon;
                  const active = isNavItemActive(item, pathname);
                  return (
                    <li key={item.to}>
                      <Link
                        to={item.to}
                        onClick={() => setMoreOpen(false)}
                        activeOptions={item.exact ? { exact: true } : undefined}
                        inactiveProps={active ? { "aria-current": "page" } : undefined}
                        className={cn(
                          "flex min-h-tap-target items-center gap-3 rounded-md px-3 type-label no-underline transition-control",
                          active
                            ? "bg-primary-soft text-primary"
                            : "text-ink hover:bg-surface-sunken",
                        )}
                      >
                        <Icon className="size-6 shrink-0" strokeWidth={2} aria-hidden="true" />
                        <span>{item.label}</span>
                      </Link>
                    </li>
                  );
                })}
                {import.meta.env.DEV && (
                  <li>
                    <Link
                      to="/design-system"
                      onClick={() => setMoreOpen(false)}
                      className="flex min-h-tap-target items-center rounded-md px-3 type-caption text-ink-muted no-underline transition-control"
                      activeProps={{ className: "bg-primary-soft text-primary" }}
                      inactiveProps={{ className: "hover:bg-surface-sunken hover:text-ink" }}
                    >
                      Design system
                    </Link>
                  </li>
                )}
              </ul>

              {import.meta.env.DEV && devRoleSwitch && <DevRoleSwitch {...devRoleSwitch} />}

              <div className="flex items-center gap-3 border-t border-line pt-4">
                <span
                  aria-hidden="true"
                  className="grid size-9 shrink-0 place-items-center rounded-md bg-shelf type-label text-primary"
                >
                  {initials}
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate type-label text-ink">{session.fullName}</span>
                  <span className="truncate type-caption text-ink-muted">{roleLabel}</span>
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={themeLabel}
                  onClick={toggleTheme}
                >
                  {theme === "dark" ? <SunIcon strokeWidth={2} /> : <MoonIcon strokeWidth={2} />}
                </Button>
                {onSignOut && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Sign out"
                    onClick={onSignOut}
                  >
                    <LogOutIcon strokeWidth={2} />
                  </Button>
                )}
              </div>
            </div>
          </SheetContent>
        </Sheet>
      </div>
    </StaffSessionContext.Provider>
  );
}

function DevRoleSwitch({ role, onChange }: DevRoleSwitchProps) {
  return (
    <div
      role="radiogroup"
      aria-label="Preview role"
      className="grid grid-cols-2 gap-1 rounded-md border border-line bg-surface-sunken p-1"
    >
      {(["admin", "employee"] as const).map((option) => {
        const selected = role === option;
        return (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(option)}
            className={cn(
              "hit-area-44 h-control-sm cursor-pointer rounded-sm px-2 type-caption-strong transition-control active:scale-96",
              selected
                ? "bg-surface-raised text-ink shadow-border"
                : "text-ink-muted hover:text-ink",
            )}
          >
            {option === "admin" ? "Admin" : "Employee"}
          </button>
        );
      })}
    </div>
  );
}
