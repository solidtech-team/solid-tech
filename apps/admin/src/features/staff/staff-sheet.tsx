import { zodResolver } from "@hookform/resolvers/zod";
import {
  applyFieldErrors,
  getGetStaffSessionQueryKey,
  getListStaffAccountsQueryKey,
  problemNotice,
  useCreateStaffAccount,
  useDeactivateStaffAccount,
  useUpdateStaffAccount,
  type FormFieldError,
  type ProblemNotice,
  type StaffAccount,
  type StaffRole,
} from "@solid-tech/api-client";
import { CreateStaffAccountRequest, UpdateStaffAccountRequest } from "@solid-tech/api-client/zod";
import { Button } from "@solid-tech/ui/components/button";
import { Callout, CalloutDescription, CalloutTitle } from "@solid-tech/ui/components/callout";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@solid-tech/ui/components/dialog";
import { ErrorSummary, type ErrorSummaryItem } from "@solid-tech/ui/components/error-summary";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@solid-tech/ui/components/field";
import { Input } from "@solid-tech/ui/components/input";
import {
  Sheet,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@solid-tech/ui/components/sheet";
import { toastNotice } from "@solid-tech/ui/components/sonner";
import { useQueryClient } from "@tanstack/react-query";
import { EyeIcon, EyeOffIcon, InfoIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import * as z from "zod";
import { PasswordChecklist } from "@/components/password-checklist";
import { RoleSegmentedControl } from "@/features/staff/role-segmented-control";
import { hasRequiredPasswordClasses, isPasswordWithinByteLimit } from "@/lib/password-rules";
import { useStaffSession } from "@/lib/staff-session";

const createStaffSchema = CreateStaffAccountRequest.extend({
  fullName: z
    .string()
    .trim()
    .min(1, "Enter a full name.")
    .max(100, "Enter a full name of up to 100 characters."),
  username: z
    .string()
    .trim()
    .min(1, "Enter a username.")
    .max(50, "Enter a username of up to 50 characters."),
  password: z
    .string()
    .min(1, "Enter a password.")
    .refine(isPasswordWithinByteLimit, "Keep passwords within 72 bytes.")
    .refine(
      hasRequiredPasswordClasses,
      "Use at least 8 characters with uppercase, lowercase, a number and a symbol.",
    ),
});

const updateStaffSchema = UpdateStaffAccountRequest.extend({
  fullName: z
    .string()
    .trim()
    .min(1, "Enter a full name.")
    .max(100, "Enter a full name of up to 100 characters."),
});

type CreateStaffValues = z.infer<typeof createStaffSchema>;
type UpdateStaffValues = z.infer<typeof updateStaffSchema>;

const inputIds: Record<string, string> = {
  fullName: "staff-full-name",
  username: "staff-username",
  password: "staff-password",
  role: "staff-role",
};

const toSummary = (errors: FormFieldError[]): ErrorSummaryItem[] =>
  errors.map(({ name, message }) => ({ id: inputIds[name], message }));

export function StaffSheet({
  open,
  onOpenChange,
  editingStaff,
  activeAdminCount,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingStaff: StaffAccount | null;
  activeAdminCount: number;
}) {
  if (editingStaff != null) {
    return (
      <EditStaffSheet
        open={open}
        onOpenChange={onOpenChange}
        staff={editingStaff}
        isLastActiveAdmin={
          editingStaff.isActive && editingStaff.role === "admin" && activeAdminCount <= 1
        }
      />
    );
  }
  return <CreateStaffSheet open={open} onOpenChange={onOpenChange} />;
}

function CreateStaffSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [showPassword, setShowPassword] = useState(false);
  const [summary, setSummary] = useState<{ items?: ErrorSummaryItem[]; notice?: ProblemNotice }>(
    {},
  );

  const form = useForm<CreateStaffValues>({
    resolver: zodResolver(createStaffSchema),
    defaultValues: {
      fullName: "",
      username: "",
      password: "",
      role: "employee",
    },
  });

  useEffect(() => {
    if (open) {
      form.reset({ fullName: "", username: "", password: "", role: "employee" });
      setShowPassword(false);
      setSummary({});
    }
  }, [open, form]);

  const createMutation = useCreateStaffAccount({
    mutation: {
      onSuccess: async () => {
        await queryClient.invalidateQueries({ queryKey: getListStaffAccountsQueryKey() });
        onOpenChange(false);
      },
      onError: (error) => {
        const fields = applyFieldErrors(error, form.setError);
        setSummary(
          fields.length > 0
            ? { items: toSummary(fields) }
            : { notice: problemNotice(error, "form") },
        );
      },
    },
  });

  const watchedPassword = form.watch("password");
  const { errors } = form.formState;

  const submitForm = form.handleSubmit((values) => {
    setSummary({});
    createMutation.mutate({
      data: {
        fullName: values.fullName.trim(),
        username: values.username.trim(),
        password: values.password,
        role: values.role,
      },
    });
  });

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right">
        <SheetHeader>
          <SheetTitle>Add staff member</SheetTitle>
        </SheetHeader>

        <form
          id="create-staff-form"
          noValidate
          onSubmit={submitForm}
          className="flex flex-1 flex-col overflow-hidden"
        >
          <div className="flex flex-1 flex-col gap-6 overflow-y-auto overscroll-contain p-6">
            <ErrorSummary {...summary}>
              {summary.notice?.kind === "offline" && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => void submitForm()}
                >
                  Try again
                </Button>
              )}
            </ErrorSummary>

            <FieldGroup>
              <Field data-invalid={!!errors.fullName}>
                <FieldLabel htmlFor={inputIds.fullName}>Full name</FieldLabel>
                <Input
                  id={inputIds.fullName}
                  placeholder="Sophea Chan"
                  autoComplete="name"
                  aria-invalid={!!errors.fullName}
                  {...form.register("fullName")}
                />
                <FieldError errors={[errors.fullName]} />
              </Field>

              <Field data-invalid={!!errors.username}>
                <FieldLabel htmlFor={inputIds.username}>Username</FieldLabel>
                <Input
                  id={inputIds.username}
                  placeholder="sophea"
                  autoComplete="off"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  aria-invalid={!!errors.username}
                  {...form.register("username")}
                />
                <FieldDescription>Used to sign in. Case-sensitive.</FieldDescription>
                <FieldError errors={[errors.username]} />
              </Field>

              <Field data-invalid={!!errors.role}>
                <FieldLabel id="create-staff-role-label">Role</FieldLabel>
                <Controller
                  control={form.control}
                  name="role"
                  render={({ field }) => (
                    <RoleSegmentedControl
                      id={inputIds.role}
                      labelledBy="create-staff-role-label"
                      value={field.value}
                      onChange={field.onChange}
                    />
                  )}
                />
                <FieldDescription>
                  Admins see cost, profit, reports and settings. Employees sell and handle stock.
                </FieldDescription>
                <FieldError errors={[errors.role]} />
              </Field>

              <Field data-invalid={!!errors.password}>
                <FieldLabel htmlFor={inputIds.password}>Temporary password</FieldLabel>
                <div className="relative">
                  <Input
                    id={inputIds.password}
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    aria-invalid={!!errors.password}
                    className="pr-12"
                    {...form.register("password")}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-controls={inputIds.password}
                    onClick={() => setShowPassword((shown) => !shown)}
                    className="absolute top-0 right-0 text-ink-muted hover:bg-transparent hover:text-ink"
                  >
                    {showPassword ? <EyeOffIcon strokeWidth={2} /> : <EyeIcon strokeWidth={2} />}
                  </Button>
                </div>
                <FieldDescription>
                  Give it to them in person. They choose their own the first time they sign in.
                </FieldDescription>
                <FieldError errors={[errors.password]} />
                <PasswordChecklist value={watchedPassword} />
              </Field>
            </FieldGroup>
          </div>

          <SheetFooter>
            <Button
              type="button"
              variant="secondary"
              disabled={createMutation.isPending}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={createMutation.isPending}
              aria-busy={createMutation.isPending}
            >
              {createMutation.isPending ? "Adding…" : "Add staff"}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}

function EditStaffSheet({
  open,
  onOpenChange,
  staff,
  isLastActiveAdmin,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  staff: StaffAccount;
  isLastActiveAdmin: boolean;
}) {
  const queryClient = useQueryClient();
  const currentSession = useStaffSession();
  const [confirmDeactivateOpen, setConfirmDeactivateOpen] = useState(false);
  const [summary, setSummary] = useState<{ items?: ErrorSummaryItem[]; notice?: ProblemNotice }>(
    {},
  );

  const form = useForm<UpdateStaffValues>({
    resolver: zodResolver(updateStaffSchema),
    defaultValues: {
      fullName: staff.fullName,
      role: staff.role,
    },
  });

  useEffect(() => {
    if (open) {
      form.reset({
        fullName: staff.fullName,
        role: staff.role,
      });
      setSummary({});
      setConfirmDeactivateOpen(false);
    }
  }, [open, staff, form]);

  const updateMutation = useUpdateStaffAccount({
    mutation: {
      onSuccess: async () => {
        await queryClient.invalidateQueries({ queryKey: getListStaffAccountsQueryKey() });
        if (staff.id === currentSession.id) {
          await queryClient.invalidateQueries({ queryKey: getGetStaffSessionQueryKey() });
        }
        onOpenChange(false);
      },
      onError: (error) => {
        const fields = applyFieldErrors(error, form.setError);
        setSummary(
          fields.length > 0
            ? { items: toSummary(fields) }
            : { notice: problemNotice(error, "form") },
        );
      },
    },
  });

  const deactivateMutation = useDeactivateStaffAccount({
    mutation: {
      onSuccess: async () => {
        await queryClient.invalidateQueries({ queryKey: getListStaffAccountsQueryKey() });
        setConfirmDeactivateOpen(false);
        onOpenChange(false);
      },
      onError: (error) => {
        setConfirmDeactivateOpen(false);
        toastNotice(problemNotice(error));
      },
    },
  });

  const isPending = updateMutation.isPending || deactivateMutation.isPending;
  const { errors } = form.formState;

  const submitForm = form.handleSubmit((values) => {
    setSummary({});
    updateMutation.mutate({
      id: staff.id,
      data: {
        fullName: values.fullName.trim(),
        role: values.role as StaffRole,
      },
    });
  });

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent side="right">
          <SheetHeader>
            <SheetTitle>Edit staff member</SheetTitle>
          </SheetHeader>

          <form
            id="edit-staff-form"
            noValidate
            onSubmit={submitForm}
            className="flex flex-1 flex-col overflow-hidden"
          >
            <div className="flex flex-1 flex-col gap-6 overflow-y-auto overscroll-contain p-6">
              <ErrorSummary {...summary}>
                {summary.notice?.kind === "offline" && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => void submitForm()}
                  >
                    Try again
                  </Button>
                )}
              </ErrorSummary>

              <FieldGroup>
                <Field data-invalid={!!errors.fullName}>
                  <FieldLabel htmlFor={inputIds.fullName}>Full name</FieldLabel>
                  <Input
                    id={inputIds.fullName}
                    autoComplete="name"
                    aria-invalid={!!errors.fullName}
                    {...form.register("fullName")}
                  />
                  <FieldError errors={[errors.fullName]} />
                </Field>

                <Field>
                  <FieldLabel htmlFor="staff-username-readonly">Username</FieldLabel>
                  <output
                    id="staff-username-readonly"
                    className="flex min-h-control-md items-center rounded-md border border-line bg-surface-sunken px-3 type-body text-ink-muted"
                  >
                    @{staff.username}
                  </output>
                  <FieldDescription>Usernames stay fixed after creation.</FieldDescription>
                </Field>

                <Field data-invalid={!!errors.role}>
                  <FieldLabel id="edit-staff-role-label">Role</FieldLabel>
                  <Controller
                    control={form.control}
                    name="role"
                    render={({ field }) => (
                      <RoleSegmentedControl
                        id={inputIds.role}
                        labelledBy="edit-staff-role-label"
                        value={field.value}
                        onChange={field.onChange}
                        disabled={isLastActiveAdmin}
                      />
                    )}
                  />
                  <FieldDescription>
                    {isLastActiveAdmin
                      ? "Make someone else an admin first before changing this role."
                      : "Admins see cost, profit, reports and settings. Employees sell and handle stock."}
                  </FieldDescription>
                  <FieldError errors={[errors.role]} />
                </Field>
              </FieldGroup>

              {staff.isActive && (
                <div className="flex flex-col gap-3 border-t border-line pt-6">
                  {isLastActiveAdmin ? (
                    <Callout tone="quiet">
                      <InfoIcon strokeWidth={2} />
                      <CalloutTitle>Last active admin</CalloutTitle>
                      <CalloutDescription>
                        Make someone else an admin first before changing this role or deactivating
                        the account.
                      </CalloutDescription>
                    </Callout>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex min-w-0 flex-col gap-1">
                        <span className="type-label text-ink">Deactivate account</span>
                        <span className="type-body-sm text-ink-muted">
                          Stops sign-in while keeping their sales history.
                        </span>
                      </div>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={isPending}
                        onClick={() => setConfirmDeactivateOpen(true)}
                      >
                        Deactivate
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </div>

            <SheetFooter>
              <Button
                type="button"
                variant="secondary"
                disabled={isPending}
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isPending} aria-busy={updateMutation.isPending}>
                {updateMutation.isPending ? "Saving…" : "Save changes"}
              </Button>
            </SheetFooter>
          </form>
        </SheetContent>
      </Sheet>

      <Dialog open={confirmDeactivateOpen} onOpenChange={setConfirmDeactivateOpen}>
        <DialogContent role="alertdialog">
          <DialogHeader>
            <DialogTitle>Deactivate {staff.fullName}?</DialogTitle>
            <DialogDescription>
              They will no longer be able to sign in. Their past sales and order history stay in
              reports, and you can reactivate the account later.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="secondary" />}>Cancel</DialogClose>
            <Button
              type="button"
              variant="danger"
              disabled={deactivateMutation.isPending}
              aria-busy={deactivateMutation.isPending}
              onClick={() => deactivateMutation.mutate({ id: staff.id })}
            >
              {deactivateMutation.isPending ? "Deactivating…" : "Deactivate"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
