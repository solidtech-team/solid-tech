import { useCallback, useSyncExternalStore } from "react";

// The admin's light/dark switch (DESIGN.md: the admin has both; the POS and the storefront
// are light only). Light is the default; the choice is saved in this browser.
// index.html applies the saved theme before the first paint.
export type Theme = "light" | "dark";

const storageKey = "solid-tech-theme";
const listeners = new Set<() => void>();

function current(): Theme {
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useTheme() {
  const theme = useSyncExternalStore(subscribe, current, () => "light" as Theme);
  const setTheme = useCallback((next: Theme) => {
    document.documentElement.classList.toggle("dark", next === "dark");
    localStorage.setItem(storageKey, next);
    for (const listener of listeners) listener();
  }, []);
  return { theme, setTheme };
}
