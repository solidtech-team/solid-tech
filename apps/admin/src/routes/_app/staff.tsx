import { createFileRoute } from "@tanstack/react-router";
import * as z from "zod";
import { StaffPage } from "@/features/staff/staff-page";

const staffSearchSchema = z.object({
  tab: z.enum(["active", "deactivated"]).catch("active"),
});

export const Route = createFileRoute("/_app/staff")({
  validateSearch: staffSearchSchema,
  component: StaffRoute,
});

function StaffRoute() {
  const { tab } = Route.useSearch();
  return <StaffPage tab={tab} />;
}
