import type { OrderStatus, PaymentMethod, PaymentStatus } from "@solid-tech/api-client";
import type { Badge } from "@solid-tech/ui/components/badge";
import type { ComponentProps } from "react";

type BadgeTone = ComponentProps<typeof Badge>["tone"];

export const orderStatuses: Record<OrderStatus, { label: string; tone: BadgeTone }> = {
  pending: { label: "Pending", tone: "warning" },
  acknowledged: { label: "Acknowledged", tone: "brand" },
  confirmed: { label: "Confirmed", tone: "brand" },
  completed: { label: "Completed", tone: "success" },
  cancelled: { label: "Cancelled", tone: "danger" },
  expired: { label: "Expired", tone: "danger" },
};

export const paymentStatuses: Record<PaymentStatus, { label: string; tone: BadgeTone }> = {
  unpaid: { label: "Unpaid", tone: "neutral" },
  partially_paid: { label: "Partly paid", tone: "warning" },
  paid: { label: "Paid", tone: "success" },
};

export const paymentMethods: Record<PaymentMethod, string> = {
  cash: "Cash",
  aba: "ABA",
  exchange_credit: "Exchange credit",
};
