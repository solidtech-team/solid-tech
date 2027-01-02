import { describe, expect, it, vi } from "vite-plus/test";
import { ApiError } from "./fetcher";
import { applyFieldErrors, fieldErrors, problemNotice, problemOf, toFormPath } from "./problem";
import {
  offlineNotice,
  problemMessages,
  unexpectedFormNotice,
  unexpectedNotice,
} from "./problem-messages";

const validationFailed = new ApiError(400, {
  title: "Bad Request",
  status: 400,
  code: "VALIDATION_FAILED",
  errors: [
    { field: "name", message: "Enter a name." },
    { field: "name", message: "Enter a name of 2 to 80 characters." },
    { field: "variants[1].price", message: "Enter a price above 0." },
  ],
});

describe("toFormPath", () => {
  it("turns list indexes into React Hook Form dots", () => {
    expect(toFormPath("name")).toBe("name");
    expect(toFormPath("variants[1].price")).toBe("variants.1.price");
    expect(toFormPath("bundles[0].items[2].quantity")).toBe("bundles.0.items.2.quantity");
  });
});

describe("problemOf", () => {
  it("reads the problem from an ApiError", () => {
    expect(problemOf(validationFailed)?.code).toBe("VALIDATION_FAILED");
  });

  it("is undefined for anything that isn't a problem", () => {
    expect(problemOf(new TypeError("Failed to fetch"))).toBeUndefined();
    expect(problemOf(new ApiError(502, "<html>Bad gateway</html>"))).toBeUndefined();
    expect(problemOf(new ApiError(500, { message: "no code" }))).toBeUndefined();
  });
});

describe("fieldErrors", () => {
  it("keeps the first message per field, with form paths", () => {
    expect(fieldErrors(validationFailed)).toEqual([
      { name: "name", message: "Enter a name." },
      { name: "variants.1.price", message: "Enter a price above 0." },
    ]);
  });

  it("is empty without field messages", () => {
    const notFound = new ApiError(404, { title: "Not Found", status: 404, code: "NOT_FOUND" });
    expect(fieldErrors(notFound)).toEqual([]);
    expect(fieldErrors(new Error("offline"))).toEqual([]);
  });

  it("skips malformed entries", () => {
    const odd = new ApiError(400, {
      code: "VALIDATION_FAILED",
      errors: [null, { field: "name" }, { field: "phone", message: "Too short." }],
    });
    expect(fieldErrors(odd)).toEqual([{ name: "phone", message: "Too short." }]);
  });
});

describe("applyFieldErrors", () => {
  it("sets each message on its field and returns them", () => {
    const setError = vi.fn();
    const applied = applyFieldErrors(validationFailed, setError);
    expect(setError.mock.calls).toEqual([
      ["name", { type: "server", message: "Enter a name." }],
      ["variants.1.price", { type: "server", message: "Enter a price above 0." }],
    ]);
    expect(applied).toHaveLength(2);
  });

  it("sets nothing for an error without field messages", () => {
    const setError = vi.fn();
    expect(applyFieldErrors(new ApiError(409, { code: "INSUFFICIENT_STOCK" }), setError)).toEqual(
      [],
    );
    expect(setError).not.toHaveBeenCalled();
  });
});

describe("problemNotice", () => {
  const problem = (code: string, status = 409) => new ApiError(status, { status, code });

  it("says the message for each known code", () => {
    for (const [code, message] of Object.entries(problemMessages)) {
      if (code === "INTERNAL_ERROR") continue;
      expect(problemNotice(problem(code))).toEqual({ kind: "problem", ...message });
    }
    expect(problemNotice(problem("INSUFFICIENT_STOCK"))).toEqual({
      kind: "problem",
      title: "Not enough stock.",
      description: "Lower the quantity, then try again.",
    });
    expect(problemNotice(problem("CATEGORY_PARENT_NOT_FOUND", 404))).toEqual({
      kind: "problem",
      title: "That parent category doesn't exist.",
      description: "Refresh the page and pick another main category.",
    });
    expect(problemNotice(problem("CATEGORY_NESTING_TOO_DEEP"))).toEqual({
      kind: "problem",
      title: "Sub-categories can't have their own sub-categories.",
      description: "Pick a main category under Show it inside.",
    });
    expect(problemNotice(problem("CATEGORY_HAS_CHILDREN"))).toEqual({
      kind: "problem",
      title: "This category already has sub-categories.",
      description: "Move its sub-categories out before placing it inside another category.",
    });
    expect(problemNotice(problem("CATEGORY_IN_USE"))).toEqual({
      kind: "problem",
      title: "This category still has products on sale.",
      description: "Move or archive those products before archiving the category.",
    });
    expect(problemNotice(problem("CATEGORY_PARENT_ARCHIVED"))).toEqual({
      kind: "problem",
      title: "Its main category is archived.",
      description: "Unarchive the main category first.",
    });
    expect(problemNotice(problem("INVALID_SETTING_VALUE", 400))).toEqual({
      kind: "problem",
      title: "That value isn't valid for this setting.",
      description: "Check the allowed format and range, then save again.",
    });
    expect(problemNotice(problem("INVALID_CREDENTIALS", 401))).toEqual({
      kind: "problem",
      title: "Wrong username or password.",
      description: "Try again.",
    });
    expect(problemNotice(problem("CSRF_TOKEN_INVALID", 403))).toEqual({
      kind: "problem",
      title: "That didn't go through.",
      description: "Try again.",
    });
    expect(problemNotice(problem("CATEGORY_SLUG_CONFLICT"))).toEqual({
      kind: "problem",
      title: "That category name was just taken.",
      description: "Try saving again.",
    });
    expect(problemNotice(problem("STAFF_USERNAME_TAKEN"))).toEqual({
      kind: "problem",
      title: "That username is already taken.",
      description: "Pick a different username and try again.",
    });
    expect(problemNotice(problem("LAST_ACTIVE_ADMIN"))).toEqual({
      kind: "problem",
      title: "Keep at least one active admin.",
      description: "Make someone else an admin first.",
    });
    expect(problemNotice(problem("STAFF_DEACTIVATED"))).toEqual({
      kind: "problem",
      title: "This account is deactivated.",
      description: "Reactivate the account before resetting its password.",
    });
    expect(problemNotice(problem("PASSWORD_CHANGE_REQUIRED", 403))).toEqual({
      kind: "problem",
      title: "Choose a new password first.",
      description: "Set a new password before using the admin app.",
    });
    expect(problemNotice(problem("PASSWORD_CHANGE_NOT_REQUIRED", 409))).toEqual({
      kind: "problem",
      title: "Your password is already changed.",
      description: "Sign out, then sign in with your new password.",
    });
    expect(problemNotice(problem("PASSWORD_TOO_WEAK", 400))).toEqual({
      kind: "problem",
      title: "That password doesn't meet the rules.",
      description:
        "Use at least 8 characters with an uppercase letter, a lowercase letter, a number and a symbol.",
    });
    expect(problemNotice(problem("PASSWORD_SAME_AS_CURRENT", 400))).toEqual({
      kind: "problem",
      title: "Choose a different password.",
      description: "Your new password can't match the temporary password.",
    });
    expect(problemNotice(problem("CATEGORY_NOT_FOUND", 404))).toEqual({
      kind: "problem",
      title: "That category doesn't exist.",
      description: "Refresh the page and pick another category.",
    });
    expect(problemNotice(problem("CATEGORY_ARCHIVED"))).toEqual({
      kind: "problem",
      title: "That category is archived.",
      description: "Pick another category, or unarchive it first.",
    });
    expect(problemNotice(problem("PRODUCT_ARCHIVED"))).toEqual({
      kind: "problem",
      title: "This product is archived.",
      description: "Unarchive the product before bringing a variant back on sale.",
    });
    expect(problemNotice(problem("PRODUCT_SLUG_CONFLICT"))).toEqual({
      kind: "problem",
      title: "That product name was just taken.",
      description: "Try saving again.",
    });
    expect(problemNotice(problem("PHOTO_TYPE_NOT_SUPPORTED"))).toEqual({
      kind: "problem",
      title: "This file can't be used.",
      description: "Pick a JPEG, PNG or WebP.",
    });
    expect(problemNotice(problem("PHOTO_TOO_LARGE"))).toEqual({
      kind: "problem",
      title: "This photo is over 5 MB.",
      description: "Pick a smaller one.",
    });
    expect(problemNotice(problem("PHOTO_LIMIT_REACHED"))).toEqual({
      kind: "problem",
      title: "A product can have up to 10 photos.",
      description: "Remove one to add another.",
    });
    expect(problemNotice(problem("VARIANT_NOT_IN_PRODUCT", 400))).toEqual({
      kind: "problem",
      title: "That variant doesn't belong to this product.",
      description: "Pick a variant from this product, or leave it for the whole product.",
    });
    expect(problemNotice(problem("PRODUCT_LINK_EXISTS", 409))).toEqual({
      kind: "problem",
      title: "This product already has this link.",
      description: "Use the one in the list, or add a different link.",
    });
    expect(problemNotice(problem("PRODUCT_LINK_EXISTS_NOT_CURRENT", 409))).toEqual({
      kind: "problem",
      title: "This product already has this link.",
      description: "It's not current, so use Make current again on it instead.",
    });
    expect(problemNotice(problem("PRODUCT_OPTION_REQUIRED", 409))).toEqual({
      kind: "problem",
      title: "Add at least one option.",
      description: "Every product needs at least one option, such as Color or Size.",
    });
    expect(problemNotice(problem("PRODUCT_STOCK_VALUE_REQUIRED", 409))).toEqual({
      kind: "problem",
      title: "Pick which value has the current stock.",
      description: "Choose which value of the new option holds the stock already on hand.",
    });
    expect(problemNotice(problem("PRODUCT_VARIANT_HAS_STOCK", 409))).toEqual({
      kind: "problem",
      title: "This option or value still has stock.",
      description: "Count or sell its stock down to 0 before removing it.",
    });
    expect(problemNotice(problem("PRODUCT_OPTION_DUPLICATE", 400))).toEqual({
      kind: "problem",
      title: "Two options or values have the same name.",
      description: "Remove or rename the duplicate, then try again.",
    });
    expect(problemNotice(problem("PRODUCT_VARIANTS_MISMATCH", 400))).toEqual({
      kind: "problem",
      title: "Each variant needs one value per option and a price.",
      description: "Check the options and variant prices, then try again.",
    });
    expect(problemNotice(problem("PRODUCT_TOO_MANY_VARIANTS", 400))).toEqual({
      kind: "problem",
      title: "That creates too many variants.",
      description: "Keep a product to 100 variants or fewer.",
    });
    expect(problemNotice(problem("CNY_TOPUP_LOCKED", 409))).toEqual({
      kind: "problem",
      title: "This top-up can't be edited anymore.",
      description: "A China order was already saved after it, so its rate is locked.",
    });
    expect(problemNotice(problem("INSUFFICIENT_CNY_BALANCE", 409))).toEqual({
      kind: "problem",
      title: "Not enough CNY balance.",
      description: "Add a CNY top-up, then save the order again.",
    });
    expect(problemNotice(problem("CHINA_ORDER_DUPLICATE_NO", 409))).toEqual({
      kind: "problem",
      title: "This order number is already recorded.",
      description: "Check the platform order number, or open the existing order.",
    });
    expect(problemNotice(problem("CHINA_ORDER_DUPLICATE_VARIANT", 400))).toEqual({
      kind: "problem",
      title: "The same variant appears more than once.",
      description: "Combine duplicate lines into one row, then try again.",
    });
    expect(problemNotice(problem("CHINA_ORDER_LINK_MISMATCH", 400))).toEqual({
      kind: "problem",
      title: "That product link doesn't match this line.",
      description: "Pick a link for the same product, variant and platform, or leave it blank.",
    });
    expect(problemNotice(problem("CHINA_ORDER_IN_COSTED_BATCH", 409))).toEqual({
      kind: "problem",
      title: "This order is in a costed batch.",
      description: "Its lines and shipping can't be changed once costing is done.",
    });
    expect(problemNotice(problem("CHINA_ORDER_NOT_EDITABLE", 409))).toEqual({
      kind: "problem",
      title: "This order can't be edited anymore.",
      description: "Only orders that are still ordered can be changed.",
    });
    expect(problemNotice(problem("CHINA_TRACKING_NUMBER_EXISTS", 409))).toEqual({
      kind: "problem",
      title: "That tracking number is already on this order.",
      description: "Check the tracking number, or enter the other package's number.",
    });
    expect(problemNotice(problem("CHINA_ORDER_IN_BATCH", 409))).toEqual({
      kind: "problem",
      title: "This order is already in a batch.",
      description: "Remove it from the batch before cancelling it.",
    });
    expect(problemNotice(problem("CHINA_ORDER_NOT_CANCELLABLE", 409))).toEqual({
      kind: "problem",
      title: "This order can't be cancelled.",
      description: "Only orders that are still ordered can be cancelled.",
    });
    expect(problemNotice(problem("VARIANT_NOT_FOUND", 404))).toEqual({
      kind: "problem",
      title: "That variant doesn't exist.",
      description: "Pick another variant, then save again.",
    });
    expect(problemNotice(problem("CHINA_ORDER_TOTAL_LOCKED", 409))).toEqual({
      kind: "problem",
      title: "This order's total can't go up.",
      description:
        "A top-up or another order changed the CNY balance after this order. Cancel it and enter it again.",
    });
    expect(problemNotice(problem("FORWARDER_NAME_EXISTS", 409))).toEqual({
      kind: "problem",
      title: "That forwarder name is already in use.",
      description: "Pick a different name, or edit the existing forwarder.",
    });
    expect(problemNotice(problem("FORWARDER_NOT_FOUND", 404))).toEqual({
      kind: "problem",
      title: "That forwarder doesn't exist.",
      description: "Refresh the page and pick another forwarder.",
    });
    expect(problemNotice(problem("FORWARDER_ARCHIVED", 400))).toEqual({
      kind: "problem",
      title: "That forwarder is archived.",
      description: "Pick an active forwarder, or unarchive this one in Settings first.",
    });
    expect(problemNotice(problem("BATCH_NOT_EDITABLE", 409))).toEqual({
      kind: "problem",
      title: "This batch can't be edited anymore.",
      description: "Batches lock once costing is done.",
    });
    expect(problemNotice(problem("BATCH_NOT_COLLECTING", 409))).toEqual({
      kind: "problem",
      title: "This batch is already marked sent.",
      description: "Refresh the page to see its latest status.",
    });
    expect(problemNotice(problem("BATCH_SENT_DATE_IN_FUTURE", 400))).toEqual({
      kind: "problem",
      title: "Sent date can't be in the future.",
      description: "Pick today or an earlier date.",
    });
    expect(problemNotice(problem("BATCH_SENT_DATE_LOCKED", 409))).toEqual({
      kind: "problem",
      title: "The sent date can't be changed now.",
      description: "Sent dates can only be corrected while the batch is sent, before boxes arrive.",
    });
    expect(problemNotice(problem("CHINA_ORDER_NOT_FOUND", 404))).toEqual({
      kind: "problem",
      title: "That China order doesn't exist.",
      description: "Refresh the page and pick another China order.",
    });
    expect(problemNotice(problem("CHINA_ORDER_NOT_ORDERED", 400))).toEqual({
      kind: "problem",
      title: "Only ordered China orders can be added to a batch.",
      description: "Pick a China order that is still ordered.",
    });
    expect(problemNotice(problem("BATCH_PARCEL_DUPLICATE", 400))).toEqual({
      kind: "problem",
      title: "This China order is already in this batch.",
      description:
        "Edit its parcel row instead, or add it to another batch if the order was split.",
    });
    expect(problemNotice(problem("BATCH_CODE_CONFLICT", 409))).toEqual({
      kind: "problem",
      title: "Couldn't create a batch code right now.",
      description: "Try saving again.",
    });
    expect(problemNotice(problem("ORDER_NOT_EXPIRED", 409))).toEqual({
      kind: "problem",
      title: "This order hasn't expired.",
      description: "Refresh the page to see where it is now.",
    });
    expect(problemNotice(problem("ITEMS_UNAVAILABLE", 409))).toEqual({
      kind: "problem",
      title: "Some items aren't available any more.",
      description: "Check what's still in stock, then order what's left.",
    });
    expect(problemNotice(problem("ORDER_PRICES_CHANGED", 409))).toEqual({
      kind: "problem",
      title: "Prices have changed since this order.",
      description: "It's more than 2 days old, so enter a new order at today's prices.",
    });
    expect(problemNotice(problem("ORDER_NOT_PAYABLE", 409))).toEqual({
      kind: "problem",
      title: "This order doesn't take payments any more.",
      description: "It was completed or cancelled, so nothing was saved.",
    });
    expect(problemNotice(problem("ORDER_HOLD_ENDED", 409))).toEqual({
      kind: "problem",
      title: "This order's hold has ended.",
      description: "Reactivate the order first, then record the payment.",
    });
    expect(problemNotice(problem("PAYMENTS_CHANGED", 409))).toEqual({
      kind: "problem",
      title: "The payments changed in the meantime.",
      description: "Yours may already be in the list. Check it before you record another.",
    });
    expect(problemNotice(problem("PAYMENT_AMOUNT_INVALID", 409))).toEqual({
      kind: "problem",
      title: "That riel amount can't be recorded.",
      description: "Enter whole riel, worth at least one cent.",
    });
    expect(problemNotice(problem("PAYMENT_ABOVE_LEFT_TO_PAY", 409))).toEqual({
      kind: "problem",
      title: "That's more than is left to pay.",
      description: "Enter what is left, or less. For cash, record what you keep.",
    });
  });

  it("never shows the server's detail", () => {
    const withDetail = new ApiError(409, { code: "INSUFFICIENT_STOCK", detail: "Only 2 left" });
    expect(JSON.stringify(problemNotice(withDetail))).not.toContain("Only 2 left");
  });

  it("says the offline notice when the API never answered", () => {
    expect(problemNotice(new TypeError("Failed to fetch"))).toBe(offlineNotice);
    expect(problemNotice(new ApiError(502, "Bad gateway"))).toBe(offlineNotice);
    expect(problemNotice(new ApiError(504, undefined), "form")).toBe(offlineNotice);
  });

  it("falls back for INTERNAL_ERROR, unknown codes and anything else", () => {
    expect(problemNotice(problem("INTERNAL_ERROR", 500))).toBe(unexpectedNotice);
    expect(problemNotice(problem("SOMETHING_NEW"))).toBe(unexpectedNotice);
    expect(problemNotice(problem("constructor"))).toBe(unexpectedNotice);
    expect(problemNotice(new ApiError(500, "<html>"))).toBe(unexpectedNotice);
    expect(problemNotice(new Error("boom"))).toBe(unexpectedNotice);
    expect(problemNotice(undefined)).toBe(unexpectedNotice);
  });

  it('leads with "That didn\'t save." on a form', () => {
    expect(problemNotice(problem("INTERNAL_ERROR", 500), "form")).toBe(unexpectedFormNotice);
    expect(unexpectedFormNotice.title).toBe("That didn't save.");
  });
});
