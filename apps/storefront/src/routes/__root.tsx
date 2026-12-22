import { BrandMark } from "@solid-tech/ui/components/brand-mark";
import { Toaster } from "@solid-tech/ui/components/sonner";
import type { QueryClient } from "@tanstack/react-query";
import { HeadContent, Link, Scripts, createRootRouteWithContext } from "@tanstack/react-router";
import { ShoppingBagIcon } from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { selectCartCount, useCartStore } from "@/features/cart/cart-store";
import appCss from "../styles.css?url";

export interface RouterContext {
  queryClient: QueryClient;
}

export const Route = createRootRouteWithContext<RouterContext>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      {
        name: "theme-color",
        content: "#e1e8f3", // lint-tokens-ignore: HTML theme-color meta requires a hex matching shelf-deep (DESIGN.md Details)
      },
      { title: "Solid Tech" },
    ],
    links: [{ rel: "stylesheet", href: appCss }],
  }),
  shellComponent: RootDocument,
});

// The HTML document the server renders around every page. Storefront is always light.
function RootDocument({ children }: { children: ReactNode }) {
  const cartCount = useCartStore(selectCartCount);

  useEffect(() => {
    void useCartStore.persist.rehydrate();
  }, []);

  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body className="min-h-screen bg-surface text-ink">
        <header className="sticky top-0 z-30 grid h-topbar grid-cols-3 items-center border-b border-line bg-shelf-deep px-2 md:px-4">
          <div />
          <Link
            to="/"
            aria-label="Solid Tech home"
            className="inline-flex min-h-tap-target items-center justify-center justify-self-center rounded-md px-2"
          >
            <BrandMark size="topbar" />
          </Link>
          <div className="flex justify-end">
            <Link
              to="/cart"
              aria-label={cartCount > 0 ? `Cart, ${cartCount} items` : "Cart"}
              className="relative inline-grid size-tap-target place-items-center rounded-md text-ink transition-control hover:bg-primary-soft active:scale-96"
            >
              <ShoppingBagIcon aria-hidden="true" className="size-5" />
              <span aria-live="polite" className="contents">
                {cartCount > 0 ? (
                  <span className="absolute top-1 right-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 type-caption-strong text-on-primary tabular-nums">
                    {cartCount}
                  </span>
                ) : null}
              </span>
            </Link>
          </div>
        </header>
        <main>{children}</main>
        <Toaster theme="light" />
        <Scripts />
      </body>
    </html>
  );
}
