// What the screen says for each problem `code` the API sends (DESIGN.md "Voice"; the wording is
// the "When something fails" artboard's): the title says what happened, the description what to
// do next. The server's own `detail` text is never shown.
//
// Each story that adds an error code to the API adds its message here in the same PR, and a
// line to the tests in problem.test.ts.

/** What to show for a failed request: `ErrorSummary` on a form, `toastNotice` anywhere else. */
export interface ProblemNotice {
  /** `offline` when the API never answered (warning tone, Wi-Fi icon); `problem` otherwise (danger). */
  kind: "problem" | "offline";
  /** What happened, in one short sentence. */
  title: string;
  /** What to do next. */
  description: string;
}

type Message = Pick<ProblemNotice, "title" | "description">;

const unexpected: Message = {
  title: "Something went wrong on our side.",
  description: "Try again; if it keeps happening, tell an admin what you were doing.",
};

export const problemMessages: Record<string, Message> = {
  VALIDATION_FAILED: {
    title: "Some details need fixing.",
    description: "Check the highlighted fields, then try again.",
  },
  UNAUTHENTICATED: {
    title: "You were signed out.",
    description: "Sign in to carry on where you were.",
  },
  // Sign in: a wrong password, an unknown username and a deactivated account all get this one,
  // so the screen never says which accounts exist or which field was wrong.
  INVALID_CREDENTIALS: {
    title: "Wrong username or password.",
    description: "Try again.",
  },
  // The X-XSRF-TOKEN header was missing or old (e.g. the API was still starting when the page
  // loaded). The answer sets a fresh token, so trying again works.
  CSRF_TOKEN_INVALID: {
    title: "That didn't go through.",
    description: "Try again.",
  },
  FORBIDDEN: {
    title: "Your account can't do this.",
    description: "Ask an admin if you need it done.",
  },
  NOT_FOUND: {
    title: "We can't find that.",
    description: "Refresh the page, then try again.",
  },
  INSUFFICIENT_STOCK: {
    title: "Not enough stock.",
    description: "Lower the quantity, then try again.",
  },
  STOCK_CHANGED: {
    title: "The stock changed in the meantime.",
    description: "Check the new number, then save again.",
  },
  COUNT_UNCHANGED: {
    title: "Your count matches the system.",
    description: "There's nothing to correct.",
  },
  CATEGORY_PARENT_NOT_FOUND: {
    title: "That parent category doesn't exist.",
    description: "Refresh the page and pick another main category.",
  },
  CATEGORY_NESTING_TOO_DEEP: {
    title: "Sub-categories can't have their own sub-categories.",
    description: "Pick a main category under Show it inside.",
  },
  CATEGORY_HAS_CHILDREN: {
    title: "This category already has sub-categories.",
    description: "Move its sub-categories out before placing it inside another category.",
  },
  CATEGORY_IN_USE: {
    title: "This category still has products on sale.",
    description: "Move or archive those products before archiving the category.",
  },
  CATEGORY_PARENT_ARCHIVED: {
    title: "Its main category is archived.",
    description: "Unarchive the main category first.",
  },
  CATEGORY_SLUG_CONFLICT: {
    title: "That category name was just taken.",
    description: "Try saving again.",
  },
  STAFF_USERNAME_TAKEN: {
    title: "That username is already taken.",
    description: "Pick a different username and try again.",
  },
  LAST_ACTIVE_ADMIN: {
    title: "Keep at least one active admin.",
    description: "Make someone else an admin first.",
  },
  STAFF_DEACTIVATED: {
    title: "This account is deactivated.",
    description: "Reactivate the account before resetting its password.",
  },
  PASSWORD_CHANGE_REQUIRED: {
    title: "Choose a new password first.",
    description: "Set a new password before using the admin app.",
  },
  PASSWORD_CHANGE_NOT_REQUIRED: {
    title: "Your password is already changed.",
    description: "Sign out, then sign in with your new password.",
  },
  PASSWORD_TOO_WEAK: {
    title: "That password doesn't meet the rules.",
    description:
      "Use at least 8 characters with an uppercase letter, a lowercase letter, a number and a symbol.",
  },
  PASSWORD_SAME_AS_CURRENT: {
    title: "Choose a different password.",
    description: "Your new password can't match the temporary password.",
  },
  CATEGORY_NOT_FOUND: {
    title: "That category doesn't exist.",
    description: "Refresh the page and pick another category.",
  },
  CATEGORY_ARCHIVED: {
    title: "That category is archived.",
    description: "Pick another category, or unarchive it first.",
  },
  PRODUCT_ARCHIVED: {
    title: "This product is archived.",
    description: "Unarchive the product before bringing a variant back on sale.",
  },
  PRODUCT_SLUG_CONFLICT: {
    title: "That product name was just taken.",
    description: "Try saving again.",
  },
  PHOTO_TYPE_NOT_SUPPORTED: {
    title: "This file can't be used.",
    description: "Pick a JPEG, PNG or WebP.",
  },
  PHOTO_TOO_LARGE: {
    title: "This photo is over 5 MB.",
    description: "Pick a smaller one.",
  },
  PHOTO_LIMIT_REACHED: {
    title: "A product can have up to 10 photos.",
    description: "Remove one to add another.",
  },
  VARIANT_NOT_IN_PRODUCT: {
    title: "That variant doesn't belong to this product.",
    description: "Pick a variant from this product, or leave it for the whole product.",
  },
  PRODUCT_LINK_EXISTS: {
    title: "This product already has this link.",
    description: "Use the one in the list, or add a different link.",
  },
  PRODUCT_LINK_EXISTS_NOT_CURRENT: {
    title: "This product already has this link.",
    description: "It's not current, so use Make current again on it instead.",
  },
  PRODUCT_OPTION_REQUIRED: {
    title: "Add at least one option.",
    description: "Every product needs at least one option, such as Color or Size.",
  },
  PRODUCT_STOCK_VALUE_REQUIRED: {
    title: "Pick which value has the current stock.",
    description: "Choose which value of the new option holds the stock already on hand.",
  },
  PRODUCT_VARIANT_HAS_STOCK: {
    title: "This option or value still has stock.",
    description: "Count or sell its stock down to 0 before removing it.",
  },
  PRODUCT_OPTION_DUPLICATE: {
    title: "Two options or values have the same name.",
    description: "Remove or rename the duplicate, then try again.",
  },
  PRODUCT_VARIANTS_MISMATCH: {
    title: "Each variant needs one value per option and a price.",
    description: "Check the options and variant prices, then try again.",
  },
  PRODUCT_TOO_MANY_VARIANTS: {
    title: "That creates too many variants.",
    description: "Keep a product to 100 variants or fewer.",
  },
  CNY_TOPUP_LOCKED: {
    title: "This top-up can't be edited anymore.",
    description: "A China order was already saved after it, so its rate is locked.",
  },
  INSUFFICIENT_CNY_BALANCE: {
    title: "Not enough CNY balance.",
    description: "Add a CNY top-up, then save the order again.",
  },
  CHINA_ORDER_DUPLICATE_NO: {
    title: "This order number is already recorded.",
    description: "Check the platform order number, or open the existing order.",
  },
  CHINA_ORDER_DUPLICATE_VARIANT: {
    title: "The same variant appears more than once.",
    description: "Combine duplicate lines into one row, then try again.",
  },
  CHINA_ORDER_LINK_MISMATCH: {
    title: "That product link doesn't match this line.",
    description: "Pick a link for the same product, variant and platform, or leave it blank.",
  },
  CHINA_ORDER_IN_COSTED_BATCH: {
    title: "This order is in a costed batch.",
    description: "Its lines and shipping can't be changed once costing is done.",
  },
  CHINA_ORDER_NOT_EDITABLE: {
    title: "This order can't be edited anymore.",
    description: "Only orders that are still ordered can be changed.",
  },
  CHINA_TRACKING_NUMBER_EXISTS: {
    title: "That tracking number is already on this order.",
    description: "Check the tracking number, or enter the other package's number.",
  },
  CHINA_ORDER_IN_BATCH: {
    title: "This order is already in a batch.",
    description: "Remove it from the batch before cancelling it.",
  },
  CHINA_ORDER_NOT_CANCELLABLE: {
    title: "This order can't be cancelled.",
    description: "Only orders that are still ordered can be cancelled.",
  },
  VARIANT_NOT_FOUND: {
    title: "That variant doesn't exist.",
    description: "Pick another variant, then save again.",
  },
  CHINA_ORDER_TOTAL_LOCKED: {
    title: "This order's total can't go up.",
    description:
      "A top-up or another order changed the CNY balance after this order. Cancel it and enter it again.",
  },
  FORWARDER_NAME_EXISTS: {
    title: "That forwarder name is already in use.",
    description: "Pick a different name, or edit the existing forwarder.",
  },
  FORWARDER_NOT_FOUND: {
    title: "That forwarder doesn't exist.",
    description: "Refresh the page and pick another forwarder.",
  },
  FORWARDER_ARCHIVED: {
    title: "That forwarder is archived.",
    description: "Pick an active forwarder, or unarchive this one in Settings first.",
  },
  BATCH_NOT_EDITABLE: {
    title: "This batch can't be edited anymore.",
    description: "Batches lock once costing is done.",
  },
  BATCH_NOT_COLLECTING: {
    title: "This batch is already marked sent.",
    description: "Refresh the page to see its latest status.",
  },
  BATCH_SENT_DATE_IN_FUTURE: {
    title: "Sent date can't be in the future.",
    description: "Pick today or an earlier date.",
  },
  BATCH_SENT_DATE_LOCKED: {
    title: "The sent date can't be changed now.",
    description: "Sent dates can only be corrected while the batch is sent, before boxes arrive.",
  },
  CHINA_ORDER_NOT_FOUND: {
    title: "That China order doesn't exist.",
    description: "Refresh the page and pick another China order.",
  },
  CHINA_ORDER_NOT_ORDERED: {
    title: "Only ordered China orders can be added to a batch.",
    description: "Pick a China order that is still ordered.",
  },
  BATCH_PARCEL_DUPLICATE: {
    title: "This China order is already in this batch.",
    description:
      "Edit its parcel row instead, or add it to another batch if the order was split.",
  },
  BATCH_CODE_CONFLICT: {
    title: "Couldn't create a batch code right now.",
    description: "Try saving again.",
  },
  INVALID_SETTING_VALUE: {
    title: "That value isn't valid for this setting.",
    description: "Check the allowed format and range, then save again.",
  },
  ORDER_NOT_EXPIRED: {
    title: "This order hasn't expired.",
    description: "Refresh the page to see where it is now.",
  },
  ITEMS_UNAVAILABLE: {
    title: "Some items aren't available any more.",
    description: "Check what's still in stock, then order what's left.",
  },
  ORDER_PRICES_CHANGED: {
    title: "Prices have changed since this order.",
    description: "It's more than 2 days old, so enter a new order at today's prices.",
  },
  ORDER_NOT_PAYABLE: {
    title: "This order doesn't take payments any more.",
    description: "It was completed or cancelled, so nothing was saved.",
  },
  ORDER_HOLD_ENDED: {
    title: "This order's hold has ended.",
    description: "Reactivate the order first, then record the payment.",
  },
  PAYMENTS_CHANGED: {
    title: "The payments changed in the meantime.",
    description: "Yours may already be in the list. Check it before you record another.",
  },
  PAYMENT_AMOUNT_INVALID: {
    title: "That riel amount can't be recorded.",
    description: "Enter whole riel, worth at least one cent.",
  },
  PAYMENT_ABOVE_LEFT_TO_PAY: {
    title: "That's more than is left to pay.",
    description: "Enter what is left, or less. For cash, record what you keep.",
  },
  INTERNAL_ERROR: unexpected,
};

/** The request never got an answer from the API (offline, or the API is down). */
export const offlineNotice: ProblemNotice = {
  kind: "offline",
  title: "Couldn't reach Solid Tech.",
  description: "Check the Wi-Fi, then try again.",
};

/** A code the table doesn't know yet, INTERNAL_ERROR, or an error that isn't a problem at all. */
export const unexpectedNotice: ProblemNotice = { kind: "problem", ...unexpected };

/** The same, on a form: the person pressed save, so lead with what they need to know. */
export const unexpectedFormNotice: ProblemNotice = {
  kind: "problem",
  title: "That didn't save.",
  description: `${unexpected.title} ${unexpected.description}`,
};
