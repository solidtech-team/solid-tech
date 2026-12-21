import { Price } from "@solid-tech/ui/components/price";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vite-plus/test";

function render(price: Parameters<typeof Price>[0]) {
  const container = document.createElement("div");
  container.innerHTML = renderToStaticMarkup(<Price {...price} />);
  return {
    /** What a screen reader gets: everything that isn't hidden from it. */
    spoken: [...container.querySelectorAll("[data-slot=price] > :not([aria-hidden])")]
      .map((part) => part.textContent)
      .join(""),
    drawn: container.querySelector("[aria-hidden]"),
  };
}

describe("Price", () => {
  test("keeps From 8px from the amount and reads them as one phrase", () => {
    const { spoken, drawn } = render({ amount: "$29.00", from: true, size: "table" });
    expect(spoken).toBe("From $29.00");
    expect(drawn?.classList).toContain("gap-2");
    expect([...drawn!.children].map((part) => part.textContent)).toEqual(["From", "$29.00"]);
  });

  test("puts the old price after the amount", () => {
    const { spoken, drawn } = render({ amount: "$29.00", was: "$35.00", size: "card" });
    expect(spoken).toBe("$29.00, was $35.00");
    expect(drawn?.querySelector("s")?.textContent).toBe("$35.00");
  });

  test("shows a price on its own as plain text", () => {
    const { spoken, drawn } = render({ amount: "$29.00", size: "large" });
    expect(spoken).toBe("$29.00");
    expect(drawn).toBeNull();
  });
});
