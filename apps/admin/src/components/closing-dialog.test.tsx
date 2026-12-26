import { Dialog, DialogContent, DialogTitle } from "@solid-tech/ui/components/dialog";
import { Sheet, SheetContent, SheetTitle } from "@solid-tech/ui/components/sheet";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test } from "vite-plus/test";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  document.body.innerHTML = "";
});

const overlays = {
  dialog: ({ open }: { open: boolean }) => (
    <Dialog open={open}>
      <DialogContent>
        <DialogTitle>Add top-up</DialogTitle>
      </DialogContent>
    </Dialog>
  ),
  sheet: ({ open }: { open: boolean }) => (
    <Sheet open={open}>
      <SheetContent>
        <SheetTitle>Add category</SheetTitle>
      </SheetContent>
    </Sheet>
  ),
};

// Save used to work again while the dialog faded out, so a double click saved twice.
test.each(["dialog", "sheet"] as const)("a closing %s can't be pressed again", async (name) => {
  // This DOM has no animations, so without one the popup would be gone at once.
  Element.prototype.getAnimations = () => [
    { finished: new Promise<Animation>(() => {}) } as Animation,
  ];
  const Overlay = overlays[name];
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  const popup = () => document.querySelector(`[data-slot="${name}-content"]`)!;

  await act(async () => root.render(<Overlay open />));
  expect(popup().hasAttribute("inert")).toBe(false);

  await act(async () => root.render(<Overlay open={false} />));
  expect(popup().hasAttribute("inert")).toBe(true);

  await act(async () => root.unmount());
});
