import { Link, Outlet, createFileRoute } from "@tanstack/react-router";

// Layout for every page behind login (the "_app" prefix adds nothing to the URL).
// The login check (redirect to /login without a session) arrives with the login story.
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
] as const;

function AppLayout() {
  return (
    <div className="flex min-h-screen">
      <nav className="flex w-48 flex-col gap-1 border-r p-4">
        <Link to="/" className="mb-2 font-semibold">
          Solid Tech
        </Link>
        {sections.map((section) => (
          <Link key={section.to} to={section.to} activeProps={{ className: "font-semibold" }}>
            {section.label}
          </Link>
        ))}
      </nav>
      <main className="flex-1 p-8">
        <Outlet />
      </main>
    </div>
  );
}
