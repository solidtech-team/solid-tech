import { Button } from "@solid-tech/ui/components/button";
import { Link, Outlet, createFileRoute } from "@tanstack/react-router";
import { MoonIcon, SunIcon } from "lucide-react";
import { useTheme } from "@/lib/theme";

// Layout for every page behind login (the "_app" prefix adds nothing to the URL).
// The login check (redirect to /login without a session) arrives with the login story,
// and the real shell (sidebar, tab bar on phones) with #37.
export const Route = createFileRoute("/_app")({
  component: AppLayout,
});

const sections = [
  { to: "/products", label: "Products" },
  { to: "/stock", label: "Stock" },
  { to: "/pos", label: "POS" },
  { to: "/orders", label: "Orders" },
  { to: "/receipts", label: "Receipts" },
  { to: "/returns", label: "Returns" },
  { to: "/reports", label: "Reports" },
  { to: "/staff", label: "Staff" },
  { to: "/settings", label: "Settings" },
  { to: "/design-system", label: "Design system" },
] as const;

function AppLayout() {
  const { theme, setTheme } = useTheme();
  return (
    <div className="flex min-h-screen bg-surface text-ink">
      <nav className="flex w-48 flex-col gap-1 border-r border-line p-4">
        <Link to="/" className="mb-2 type-label">
          Solid Tech
        </Link>
        {sections.map((section) => (
          <Link
            key={section.to}
            to={section.to}
            className="type-body-sm text-ink-muted"
            activeProps={{ className: "font-semibold text-ink" }}
          >
            {section.label}
          </Link>
        ))}
        <Button
          variant="ghost"
          size="icon"
          className="mt-auto"
          aria-label={theme === "dark" ? "Use the light theme" : "Use the dark theme"}
          onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
        >
          {theme === "dark" ? <SunIcon /> : <MoonIcon />}
        </Button>
      </nav>
      <main className="flex-1 p-8">
        <Outlet />
      </main>
    </div>
  );
}
