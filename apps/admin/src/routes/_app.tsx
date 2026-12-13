import { Outlet, createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/app-shell";
import { DEV_SESSIONS, useDevStaffRole } from "@/lib/staff-session";

// Layout for every page behind login (the "_app" prefix adds nothing to the URL).
// Until PLT-1 (#34) connects the real staff session and login redirect, dev builds use
// a dev-only role switch and production builds use the employee session, so a build
// deployed before login shows no admin-only section.
export const Route = createFileRoute("/_app")({
  component: AppLayout,
});

function AppLayout() {
  const { role, setRole, session } = useDevStaffRole();
  const activeSession = import.meta.env.DEV ? session : DEV_SESSIONS.employee;

  return (
    <AppShell
      session={activeSession}
      devRoleSwitch={import.meta.env.DEV ? { role, onChange: setRole } : undefined}
    >
      <Outlet />
    </AppShell>
  );
}
