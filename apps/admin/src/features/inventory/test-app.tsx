import type { StockMovement, StockMovementPage } from "@solid-tech/api-client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, vi } from "vite-plus/test";
import { routeTree } from "@/routeTree.gen";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

export interface ApiRequest {
  method: string;
  path: string;
  params: URLSearchParams;
  body: unknown;
}

/** An error answer, as the API sends it. */
export function problem(status: number, code: string): Response {
  return new Response(JSON.stringify({ title: code, status, code }), {
    status,
    headers: { "Content-Type": "application/problem+json" },
  });
}

export function movementPage(
  items: StockMovement[],
  more: Partial<StockMovementPage> = {},
): StockMovementPage {
  return { items, page: 0, size: 20, totalItems: items.length, totalPages: 1, ...more };
}

/** Opens the whole app at `url`, signed in as an employee or `role`; `answer` stands in for the API. */
export async function openApp(
  url: string,
  answer: (request: ApiRequest) => unknown,
  { role = "employee" }: { role?: "employee" | "admin" } = {},
) {
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const { pathname, searchParams } = new URL(
      input instanceof Request ? input.url : String(input),
      "http://x",
    );
    const reply =
      pathname === "/api/v1/staff/session"
        ? { id: 1, fullName: "Sok", username: "sok", role, mustChangePassword: false }
        : await answer({
            method: init?.method ?? "GET",
            path: pathname,
            params: searchParams,
            body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
          });
    return reply instanceof Response
      ? reply
      : new Response(JSON.stringify(reply), { headers: { "Content-Type": "application/json" } });
  });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [url] }),
    context: { queryClient },
  });
  await router.load();
  const container = document.createElement("div");
  document.body.appendChild(container);
  await act(async () => {
    createRoot(container).render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
  });
  return { container, router, queryClient };
}

export function button(container: HTMLElement, name: string): HTMLButtonElement {
  const found = [...container.querySelectorAll("button")].find((el) => el.textContent === name);
  if (!found) throw new Error(`No button "${name}"`);
  return found;
}

export const waitForText = (container: HTMLElement, text: string) =>
  act(() => vi.waitFor(() => expect(container.textContent).toContain(text)));

// The open dialog and its parts, for the stock change dialogs.

export const dialog = () => document.querySelector<HTMLElement>("[role=dialog]")!;

/** The result row as a screen reader gives it: its parts in order. */
export const dialogResult = () => {
  const parts = document.createTreeWalker(
    dialog().querySelector("[role=status]")!,
    NodeFilter.SHOW_TEXT,
  );
  const texts: string[] = [];
  while (parts.nextNode()) texts.push(parts.currentNode.textContent!.trim());
  return texts.filter(Boolean).join(" ");
};

export const dialogNote = () => dialog().querySelector("textarea")!;

export async function typeNote(value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(
      dialogNote(),
      value,
    );
    dialogNote().dispatchEvent(new Event("input", { bubbles: true }));
  });
}

/** Presses the dialog's button with this accessible name, such as "One more". */
export const pressInDialog = (name: string) =>
  act(async () => dialog().querySelector<HTMLButtonElement>(`[aria-label="${name}"]`)!.click());
