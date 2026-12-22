import { QueryClient } from "@tanstack/react-query";
import { createMemoryHistory, createRouter } from "@tanstack/react-router";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import { routeTree } from "../routeTree.gen";

// The real route tree, run without drawing anything: what /p/$productSlug decides from the API's
// answer to GET /api/v1/public/products/{slug}.

function answerProductWith(status: number, body: unknown) {
  const fetch = vi.fn(
    async () =>
      new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
      }),
  );
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

async function open(path: string) {
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
    context: { queryClient: new QueryClient() },
  });
  await router.load();
  return router.state.matches.find((match) => match.routeId === "/p/$productSlug");
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("/p/$productSlug", () => {
  test("a missing or archived product is not found at once, so the server answers 404", async () => {
    const fetch = answerProductWith(404, { status: 404, code: "NOT_FOUND" });

    const match = await open("/p/gone");

    expect(match?.status).toBe("notFound");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  test("a product that exists loads", async () => {
    answerProductWith(200, {
      id: 1,
      name: "Braided USB-C cable",
      slug: "braided-usb-c-cable",
      description: null,
      warrantyDays: 180,
      flatDeliveryFee: null,
      category: { id: 1, name: "Cables", slug: "cables" },
      options: [],
      variants: [],
      photos: [],
    });

    const match = await open("/p/braided-usb-c-cable");

    expect(match?.status).toBe("success");
    expect(match?.loaderData).toMatchObject({ product: { slug: "braided-usb-c-cable" } });
  });
});
