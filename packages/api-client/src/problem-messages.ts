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
    description: "Lower the quantity or take it off the sale.",
  },
  INVALID_PHONE: {
    title: "That phone number doesn't look right.",
    description: "Use 9 or 10 local digits like 012 345 678, or an international number starting with +.",
  },
  INVALID_TELEGRAM: {
    title: "That Telegram username doesn't look right.",
    description: "Use 5 to 32 letters, numbers or underscores, or paste a t.me link.",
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
