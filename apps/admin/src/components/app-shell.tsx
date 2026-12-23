import { BrandMark } from "@solid-tech/ui/components/brand-mark";
import { Button } from "@solid-tech/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@solid-tech/ui/components/dropdown-menu";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@solid-tech/ui/components/sheet";
import { Link, useRouterState } from "@tanstack/react-router";
import { ChevronUpIcon, EllipsisIcon, LogOutIcon, MoonIcon, SunIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { AdminOnlyGuard } from "@/components/admin-only-guard";
import {
  getAdminOnlySection,
  getStaffInitials,
  getVisibleNavGroups,
  isNavItemActive,
  splitPhoneNavItems,
  StaffSessionContext,
  type StaffSession,
} from "@/lib/staff-session";
import { useTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";

export interface AppShellProps {
  session: StaffSession;
  pendingOrdersCount?: number;
  onSignOut?: () => void;
  children: ReactNode;
}

// Hover fades in on a layer of its own, so the active item can change instantly.
const navHover =
  "relative isolate before:absolute before:inset-0 before:-z-10 before:rounded-md before:bg-shelf before:opacity-0 before:transition-opacity before:duration-150 hover:before:opacity-100";
const navActive = "relative bg-primary-soft text-primary";

export function AppShell({ session, pendingOrdersCount = 0, onSignOut, children }: AppShellProps) {
  const { theme, setTheme } = useTheme();
  const [moreOpen, setMoreOpen] = useState(false);
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const isAdmin = session.role === "admin";
  const navGroups = getVisibleNavGroups(session.role);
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

        {/* An 80px rail from lg, the 232px sidebar from xl (DESIGN.md "Responsive") */}
        <nav
          aria-label={shellSubtitle}
          data-density="dense"
          className="sticky top-0 hidden h-dvh w-rail shrink-0 flex-col gap-4 overflow-y-auto border-r border-line bg-surface px-2 py-4 lg:flex xl:w-sidebar xl:px-3"
        >
          <Link
            to="/"
            aria-label="Solid Tech, Overview"
            className="flex items-center gap-3 self-center rounded-md text-ink no-underline xl:self-stretch xl:px-1"
          >
            <BrandMark />
            <span translate="no" className="hidden truncate type-label xl:block">
              Solid Tech
            </span>
          </Link>

          {navGroups.map((group) => (
            <ul key={group[0].to} className="flex flex-col gap-1">
              {group.map((item) => {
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
                        "flex h-topbar flex-col items-center justify-center gap-1 rounded-md type-caption no-underline xl:h-tap-target xl:flex-row xl:justify-start xl:gap-3 xl:px-3 xl:type-label",
                        active ? navActive : ["text-ink", navHover],
                      )}
                    >
                      <span className="relative">
                        <Icon className="size-5 shrink-0" strokeWidth={2} aria-hidden="true" />
                        {showCount && (
                          <OrderCount
                            count={pendingOrdersCount}
                            className="absolute -top-2 -right-3 xl:hidden"
                          />
                        )}
                      </span>
                      <span>{item.label}</span>
                      {showCount && (
                        <>
                          <OrderCount
                            count={pendingOrdersCount}
                            className="ml-auto hidden xl:inline-grid"
                          />
                          <span className="sr-only">{pendingOrdersCount} orders to handle</span>
                        </>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          ))}

          <div className="mt-auto flex flex-col gap-2">
            {import.meta.env.DEV && (
              <Link
                to="/design-system"
                className="flex min-h-tap-target items-center rounded-md text-center type-caption no-underline xl:px-3 xl:text-left"
                activeProps={{ className: navActive }}
                inactiveProps={{ className: cn("text-ink-muted", navHover) }}
              >
                Design system
              </Link>
            )}

            <div className="border-t border-line pt-2">
              <DropdownMenu>
                <DropdownMenuTrigger
                  aria-label={`${session.fullName}, ${roleLabel}`}
                  className={cn(
                    "flex w-full cursor-pointer items-center justify-center gap-3 rounded-md p-2 text-left xl:justify-start",
                    navHover,
                  )}
                >
                  <StaffAvatar initials={initials} />
                  <span className="hidden min-w-0 flex-1 flex-col xl:flex">
                    <span title={session.fullName} className="truncate type-label text-ink">
                      {session.fullName}
                    </span>
                    <span className="truncate type-caption text-ink-muted">{roleLabel}</span>
                  </span>
                  <ChevronUpIcon
                    strokeWidth={2}
                    aria-hidden="true"
                    className="hidden size-4 shrink-0 text-ink-muted xl:block"
                  />
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  side="top"
                  collisionPadding={8}
                  className="max-w-sidebar xl:min-w-(--anchor-width)"
                >
                  <DropdownMenuGroup>
                    <DropdownMenuLabel className="flex flex-col">
                      <span className="wrap-anywhere">{session.fullName}</span>
                      <span className="type-caption text-ink-muted">{roleLabel}</span>
                    </DropdownMenuLabel>
                    <DropdownMenuItem onClick={toggleTheme}>
                      {theme === "dark" ? (
                        <SunIcon strokeWidth={2} />
                      ) : (
                        <MoonIcon strokeWidth={2} />
                      )}
                      {themeLabel}
                    </DropdownMenuItem>
                    {onSignOut && (
                      <DropdownMenuItem onClick={onSignOut}>
                        <LogOutIcon strokeWidth={2} />
                        Sign out
                      </DropdownMenuItem>
                    )}
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </nav>

        <main
          id="main-content"
          className={cn(
            "flex min-w-0 flex-1 flex-col p-4 pb-tabbar md:px-8 md:pt-6 lg:pb-8",
            isPos && "light bg-surface-sunken text-ink",
          )}
        >
          {/* Every page fills the screen up to page-max, so they all start at the same left edge
              (DESIGN.md "Layout"); the POS has no maximum. */}
          <div className={cn("flex w-full flex-1 flex-col", !isPos && "mx-auto max-w-page-max")}>
            {blockedSection ? (
              <AdminOnlyGuard section={blockedSection} staffName={session.fullName} />
            ) : (
              children
            )}
          </div>
        </main>

        {/* Bottom tab bar on phones and tablets (max 5 items: 4 primary + More sheet). A form page
            pins its Save there instead, and styles.css hides the bar (DESIGN.md "Main column and
            side panel"). */}
        <nav
          aria-label={shellSubtitle}
          data-slot="tab-bar"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface pb-safe lg:hidden"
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
                        <OrderCount
                          count={pendingOrdersCount}
                          className="absolute -top-2 -right-3"
                        />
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
          <SheetContent side="bottom" className="lg:hidden">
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
                          "flex min-h-tap-target items-center gap-3 rounded-md px-3 type-label no-underline",
                          active ? navActive : ["text-ink", navHover],
                        )}
                      >
                        <Icon className="size-5 shrink-0" strokeWidth={2} aria-hidden="true" />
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
                      className="flex min-h-tap-target items-center rounded-md px-3 type-caption no-underline"
                      activeProps={{ className: navActive }}
                      inactiveProps={{ className: cn("text-ink-muted", navHover) }}
                    >
                      Design system
                    </Link>
                  </li>
                )}
              </ul>

              <div className="flex items-center gap-3 border-t border-line pt-4">
                <StaffAvatar initials={initials} />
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

function OrderCount({ count, className }: { count: number; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-grid min-w-5 place-items-center rounded-full bg-primary px-1 type-caption-strong text-on-primary tabular-nums",
        className,
      )}
    >
      {count}
    </span>
  );
}

function StaffAvatar({ initials }: { initials: string }) {
  return (
    <span
      aria-hidden="true"
      className="grid size-9 shrink-0 place-items-center rounded-md bg-shelf type-label text-primary"
    >
      {initials}
    </span>
  );
}
