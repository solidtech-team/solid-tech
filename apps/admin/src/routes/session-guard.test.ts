import { QueryClient } from "@tanstack/react-query";
import { createMemoryHistory, createRouter } from "@tanstack/react-router";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import { routeTree } from "../routeTree.gen";

// The real route tree, run without drawing anything: what the `_app` and `/login` routes decide
// from the API's answer to GET /api/v1/staff/session (AC4, AC5).

const employee = { id: 7, fullName: "Sophea Chan", username: "sophea", role: "employee" };

function answerSessionWith(status: number, body: unknown) {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(JSON.stringify(body), {
          status,
          headers: { "Content-Type": "application/json" },
        }),
    ),
  );
}

async function open(path: string) {
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
    context: { queryClient: new QueryClient() },
  });
  await router.load();
  return router;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("pages behind login", () => {
  test("without a session they send you to /login, remembering the page", async () => {
    answerSessionWith(401, { status: 401, code: "UNAUTHENTICATED" });

    const router = await open("/orders");

    expect(router.state.location.pathname).toBe("/login");
    expect(router.state.location.search).toEqual({ redirect: "/orders" });
  });

  test("with a session they open, and the shell gets the signed-in staff member", async () => {
    answerSessionWith(200, employee);

    const router = await open("/orders");

    expect(router.state.location.pathname).toBe("/orders");
    const app = router.state.matches.find((match) => match.routeId === "/_app");
    expect(app?.context).toMatchObject({ session: employee });
  });
});

describe("/login", () => {
  test("while signed in it goes on to the page you were heading for", async () => {
    answerSessionWith(200, employee);

    const router = await open("/login?redirect=%2Fstock");

    expect(router.state.location.pathname).toBe("/stock");
  });
});
