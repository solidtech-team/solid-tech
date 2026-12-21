import { create } from "zustand";
import { persist } from "zustand/middleware";

// Storefront cart holds ONLY variant ids and quantities (AGENTS.md "Frontend state and validation").
// Names, prices and stock always come from TanStack Query (prices only from the server).
export interface CartItem {
  variantId: number;
  quantity: number;
}

export type AddToCartResult =
  | { added: true; quantityInCart: number }
  | { added: false; reason: "out_of_stock" | "stock_limit"; quantityInCart: number };

interface CartState {
  items: CartItem[];
  addItem: (variantId: number, maxAvailable: number) => AddToCartResult;
  clear: () => void;
}

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      items: [],
      addItem: (variantId, maxAvailable) => {
        const existing = get().items.find((item) => item.variantId === variantId);
        const currentQuantity = existing?.quantity ?? 0;

        if (maxAvailable <= 0) {
          return { added: false, reason: "out_of_stock", quantityInCart: currentQuantity };
        }
        if (currentQuantity >= maxAvailable) {
          return { added: false, reason: "stock_limit", quantityInCart: currentQuantity };
        }

        const nextQuantity = currentQuantity + 1;
        set((state) => ({
          items: existing
            ? state.items.map((item) =>
                item.variantId === variantId ? { ...item, quantity: nextQuantity } : item,
              )
            : [...state.items, { variantId, quantity: nextQuantity }],
        }));
        return { added: true, quantityInCart: nextQuantity };
      },
      clear: () => set({ items: [] }),
    }),
    {
      name: "solid-tech-cart",
      // Pages render on the server where localStorage does not exist (apps/storefront/AGENTS.md).
      // RootDocument calls persist.rehydrate() in a useEffect so SSR and first browser render match.
      skipHydration: true,
      partialize: (state) => ({ items: state.items }),
    },
  ),
);

export function selectCartCount(state: CartState): number {
  return state.items.reduce((sum, item) => sum + item.quantity, 0);
}

export function selectVariantQuantity(items: CartItem[], variantId: number): number {
  return items.find((item) => item.variantId === variantId)?.quantity ?? 0;
}
