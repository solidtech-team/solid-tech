import { ApiError, problemNotice } from "@solid-tech/api-client";
import { Button } from "@solid-tech/ui/components/button";
import { toast, toastNotice } from "@solid-tech/ui/components/sonner";

// Actions with no form (a button on a row, a menu item) report a failure with
// `toastNotice(problemNotice(error))`. The buttons "send" a sample answer instead of calling the API.
const shortStock = new ApiError(409, { status: 409, code: "INSUFFICIENT_STOCK" });
const offline = new TypeError("Failed to fetch");

export function ToastSample() {
  const refreshOffline = () =>
    toastNotice(problemNotice(offline), {
      action: { label: "Try again", onClick: refreshOffline },
    });

  return (
    <div className="flex flex-wrap gap-3">
      <Button variant="secondary" onClick={() => toastNotice(problemNotice(shortStock))}>
        Add to ticket
      </Button>
      <Button variant="secondary" onClick={refreshOffline}>
        Refresh stock while offline
      </Button>
      <Button variant="secondary" onClick={() => toast.success("Stock received")}>
        Receive stock
      </Button>
    </div>
  );
}
