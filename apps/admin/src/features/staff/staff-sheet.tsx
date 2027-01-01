import { zodResolver } from "@hookform/resolvers/zod";
import {
  applyFieldErrors,
  getGetStaffSessionQueryOptions,
  getListStaffAccountsQueryKey,
  problemNotice,
  useCreateStaffAccount,
  useDeactivateStaffAccount,
  useResetStaffPassword,
  useUpdateStaffAccount,
  type FormFieldError,
  type ProblemNotice,
  type StaffAccount,
  type StaffRole,
} from "@solid-tech/api-client";
import {
  CreateStaffAccountRequest,
  ResetStaffPasswordRequest,
  UpdateStaffAccountRequest,
} from "@solid-tech/api-client/zod";
import { Button } from "@solid-tech/ui/components/button";
import { Callout, CalloutDescription, CalloutTitle } from "@solid-tech/ui/components/callout";
import {
  Dialog,
  DialogClose,
  DialogContent,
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
import { useNavigate, useRouter } from "@tanstack/react-router";
import { CheckCircle2Icon, EyeIcon, EyeOffIcon, InfoIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import * as z from "zod";
import { PasswordChecklist } from "@/components/password-checklist";
import { SegmentedControl } from "@/components/segmented-control";
import { CopyLine } from "@/features/staff/copy-line";
import { hasRequiredPasswordClasses, isPasswordWithinByteLimit } from "@/lib/password-rules";
import { isSignedOut } from "@/lib/session-redirect";
import { useStaffSession } from "@/lib/staff-session";

const ROLE_OPTIONS: ReadonlyArray<{ value: StaffRole; label: string }> = [
  { value: "employee", label: "Employee" },
  { value: "admin", label: "Admin" },
];

const usernamePattern = /^[A-Za-z0-9]+$/;

const usernameField = z
  .string()
  .trim()
  .min(1, "Enter a username.")
  .max(50, "Enter a username of up to 50 characters.")
  .regex(usernamePattern, "Use letters and numbers only, with no spaces.");

const createStaffSchema = CreateStaffAccountRequest.extend({
  fullName: z
    .string()
    .trim()
    .min(1, "Enter a full name.")
    .max(100, "Enter a full name of up to 100 characters."),
  username: usernameField,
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
  username: usernameField,
});

const resetPasswordSchema = ResetStaffPasswordRequest.extend({
  temporaryPassword: z
    .string()
    .min(1, "Enter a temporary password.")
    .refine(isPasswordWithinByteLimit, "Keep passwords within 72 bytes.")
    .refine(
      hasRequiredPasswordClasses,
      "Use at least 8 characters with uppercase, lowercase, a number and a symbol.",
    ),
});

type CreateStaffValues = z.infer<typeof createStaffSchema>;
type UpdateStaffValues = z.infer<typeof updateStaffSchema>;
type ResetPasswordValues = z.infer<typeof resetPasswordSchema>;

const inputIds: Record<string, string> = {
  fullName: "staff-full-name",
  username: "staff-username",
  password: "staff-password",
  role: "staff-role",
  temporaryPassword: "staff-temporary-password",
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
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: getListStaffAccountsQueryKey() });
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

  const handleOpenChange = (nextOpen: boolean, eventDetails?: { cancel: () => void }) => {
    if (!nextOpen && createMutation.isPending) {
      eventDetails?.cancel();
      return;
    }
    onOpenChange(nextOpen);
  };

  return (
    <Sheet open={open} onOpenChange={handleOpenChange}>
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
                <FieldDescription>
                  What they type to sign in. Letters and numbers, no spaces.
                </FieldDescription>
                <FieldError errors={[errors.username]} />
              </Field>

              <Field data-invalid={!!errors.role}>
                <FieldLabel id="create-staff-role-label">Role</FieldLabel>
                <Controller
                  control={form.control}
                  name="role"
                  render={({ field }) => (
                    <SegmentedControl
                      id={inputIds.role}
                      options={ROLE_OPTIONS}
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
  const router = useRouter();
  const navigate = useNavigate();
  const currentSession = useStaffSession();
  const openAccountIdRef = useRef<number | null>(open ? staff.id : null);
  openAccountIdRef.current = open ? staff.id : null;
  const [confirmDeactivateOpen, setConfirmDeactivateOpen] = useState(false);
  const [showTemporaryPassword, setShowTemporaryPassword] = useState(false);
  const [savedTemporaryPassword, setSavedTemporaryPassword] = useState<string | null>(null);
  const [summary, setSummary] = useState<{ items?: ErrorSummaryItem[]; notice?: ProblemNotice }>(
    {},
  );
  const [resetSummary, setResetSummary] = useState<{
    items?: ErrorSummaryItem[];
    notice?: ProblemNotice;
  }>({});

  const form = useForm<UpdateStaffValues>({
    resolver: zodResolver(updateStaffSchema),
    defaultValues: {
      fullName: staff.fullName,
      username: staff.username,
      role: staff.role,
    },
  });

  const resetForm = useForm<ResetPasswordValues>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { temporaryPassword: "" },
  });

  useEffect(() => {
    if (open) {
      form.reset({
        fullName: staff.fullName,
        username: staff.username,
        role: staff.role,
      });
      resetForm.reset({ temporaryPassword: "" });
      setSummary({});
      setResetSummary({});
      setShowTemporaryPassword(false);
      setSavedTemporaryPassword(null);
      setConfirmDeactivateOpen(false);
    } else {
      setSavedTemporaryPassword(null);
    }
  }, [open, staff.id, staff.fullName, staff.username, staff.role, form, resetForm]);

  const updateMutation = useUpdateStaffAccount({
    mutation: {
      onSuccess: async (updated) => {
        // The form fills from the list, so opening it again before the refresh must show this save.
        queryClient.setQueryData<StaffAccount[]>(getListStaffAccountsQueryKey(), (accounts) =>
          accounts?.map((account) => (account.id === updated.id ? updated : account)),
        );
        if (staff.id === currentSession.id) {
          try {
            await queryClient.query({
              ...getGetStaffSessionQueryOptions(),
              staleTime: 0,
            });
            void queryClient.invalidateQueries({ queryKey: getListStaffAccountsQueryKey() });
            await router.invalidate();
            onOpenChange(false);
          } catch (error) {
            if (isSignedOut(error)) {
              onOpenChange(false);
              queryClient.clear();
              await navigate({ to: "/login", replace: true });
              return;
            }
            throw error;
          }
          return;
        }
        void queryClient.invalidateQueries({ queryKey: getListStaffAccountsQueryKey() });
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

  const resetMutation = useResetStaffPassword({
    mutation: {
      onSuccess: (_updated, variables) => {
        void queryClient.invalidateQueries({ queryKey: getListStaffAccountsQueryKey() });
        if (openAccountIdRef.current === variables.id) {
          setSavedTemporaryPassword(variables.data.temporaryPassword);
          resetForm.reset({ temporaryPassword: "" });
        }
      },
      onError: (error) => {
        const fields = applyFieldErrors(error, resetForm.setError);
        setResetSummary(
          fields.length > 0
            ? { items: toSummary(fields) }
            : { notice: problemNotice(error, "form") },
        );
      },
    },
  });

  const deactivateMutation = useDeactivateStaffAccount({
    mutation: {
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: getListStaffAccountsQueryKey() });
        setConfirmDeactivateOpen(false);
        onOpenChange(false);
      },
      onError: (error) => {
        setConfirmDeactivateOpen(false);
        toastNotice(problemNotice(error));
      },
    },
  });

  const isPending =
    updateMutation.isPending || resetMutation.isPending || deactivateMutation.isPending;
  const { errors } = form.formState;
  const { errors: resetErrors } = resetForm.formState;
  const watchedUsername = form.watch("username");
  const watchedTemporaryPassword = resetForm.watch("temporaryPassword");
  const usernameChanged = watchedUsername.trim() !== staff.username;

  const submitForm = form.handleSubmit((values) => {
    setSummary({});
    updateMutation.mutate({
      id: staff.id,
      data: {
        fullName: values.fullName.trim(),
        username: values.username.trim(),
        role: values.role as StaffRole,
      },
    });
  });

  const submitResetPassword = resetForm.handleSubmit((values) => {
    setResetSummary({});
    resetMutation.mutate({
      id: staff.id,
      data: { temporaryPassword: values.temporaryPassword },
    });
  });

  const handleOpenChange = (nextOpen: boolean, eventDetails?: { cancel: () => void }) => {
    if (!nextOpen && isPending) {
      eventDetails?.cancel();
      return;
    }
    onOpenChange(nextOpen);
  };

  const handleDeactivateDialogOpenChange = (
    nextOpen: boolean,
    eventDetails?: { cancel: () => void },
  ) => {
    if (!nextOpen && deactivateMutation.isPending) {
      eventDetails?.cancel();
      return;
    }
    setConfirmDeactivateOpen(nextOpen);
  };

  return (
    <>
      <Sheet open={open} onOpenChange={handleOpenChange}>
        <SheetContent side="right">
          <SheetHeader>
            <SheetTitle>Edit {staff.fullName}</SheetTitle>
          </SheetHeader>

          <div className="flex flex-1 flex-col overflow-hidden">
            <div className="flex flex-1 flex-col gap-6 overflow-y-auto overscroll-contain p-6">
              <form
                id="edit-staff-form"
                noValidate
                onSubmit={submitForm}
                className="flex flex-col gap-6"
              >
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

                  <Field data-invalid={!!errors.username}>
                    <FieldLabel htmlFor={inputIds.username}>Username</FieldLabel>
                    <Input
                      id={inputIds.username}
                      autoComplete="off"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      aria-invalid={!!errors.username}
                      {...form.register("username")}
                    />
                    <FieldDescription>
                      What they type to sign in. Letters and numbers, no spaces.
                    </FieldDescription>
                    {usernameChanged && (
                      <p className="type-caption text-warning">
                        They&apos;ll be signed out and must use the new username.
                      </p>
                    )}
                    <FieldError errors={[errors.username]} />
                  </Field>

                  <Field data-invalid={!!errors.role}>
                    <FieldLabel id="edit-staff-role-label">Role</FieldLabel>
                    <Controller
                      control={form.control}
                      name="role"
                      render={({ field }) => (
                        <SegmentedControl
                          id={inputIds.role}
                          options={ROLE_OPTIONS}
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
              </form>

              {staff.isActive && (
                <div className="flex flex-col gap-4 border-t border-line pt-6">
                  <div className="flex flex-col gap-1">
                    <h2 className="type-label text-ink">Password</h2>
                    <p className="type-body-sm text-pretty text-ink-muted">
                      Reset it when {staff.fullName} has forgotten theirs. Staff can&apos;t reset
                      their own.
                    </p>
                  </div>

                  {savedTemporaryPassword != null ? (
                    <div className="flex flex-col gap-3">
                      <Callout tone="success">
                        <CheckCircle2Icon strokeWidth={2} />
                        <CalloutTitle>Temporary password saved</CalloutTitle>
                        <CalloutDescription>
                          Give it to {staff.fullName} in person, not in a chat. When they sign in
                          with it, they must choose their own password before they can do anything
                          else.
                        </CalloutDescription>
                      </Callout>
                      <CopyLine
                        value={savedTemporaryPassword}
                        label={`Temporary password for ${staff.username}`}
                      />
                    </div>
                  ) : (
                    <form
                      id="reset-password-form"
                      noValidate
                      onSubmit={submitResetPassword}
                      className="flex flex-col gap-4"
                    >
                      <ErrorSummary {...resetSummary}>
                        {resetSummary.notice?.kind === "offline" && (
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => void submitResetPassword()}
                          >
                            Try again
                          </Button>
                        )}
                      </ErrorSummary>

                      <Field data-invalid={!!resetErrors.temporaryPassword}>
                        <FieldLabel htmlFor={inputIds.temporaryPassword}>
                          Temporary password
                        </FieldLabel>
                        <div className="relative">
                          <Input
                            id={inputIds.temporaryPassword}
                            type={showTemporaryPassword ? "text" : "password"}
                            autoComplete="new-password"
                            autoCapitalize="none"
                            autoCorrect="off"
                            spellCheck={false}
                            aria-invalid={!!resetErrors.temporaryPassword}
                            className="pr-12"
                            {...resetForm.register("temporaryPassword")}
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={showTemporaryPassword ? "Hide password" : "Show password"}
                            aria-controls={inputIds.temporaryPassword}
                            onClick={() => setShowTemporaryPassword((shown) => !shown)}
                            className="absolute top-0 right-0 text-ink-muted hover:bg-transparent hover:text-ink"
                          >
                            {showTemporaryPassword ? (
                              <EyeOffIcon strokeWidth={2} />
                            ) : (
                              <EyeIcon strokeWidth={2} />
                            )}
                          </Button>
                        </div>
                        <FieldError errors={[resetErrors.temporaryPassword]} />
                        <PasswordChecklist value={watchedTemporaryPassword} />
                      </Field>

                      <div>
                        <Button
                          type="submit"
                          variant="secondary"
                          disabled={isPending}
                          aria-busy={resetMutation.isPending}
                        >
                          {resetMutation.isPending ? "Saving…" : "Set temporary password"}
                        </Button>
                      </div>
                    </form>
                  )}
                </div>
              )}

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
              <Button
                type="submit"
                form="edit-staff-form"
                disabled={isPending}
                aria-busy={updateMutation.isPending}
              >
                {updateMutation.isPending ? "Saving…" : "Save changes"}
              </Button>
            </SheetFooter>
          </div>
        </SheetContent>
      </Sheet>

      <Dialog open={confirmDeactivateOpen} onOpenChange={handleDeactivateDialogOpenChange}>
        <DialogContent role="alertdialog">
          <DialogHeader>
            <DialogTitle>Deactivate {staff.fullName}?</DialogTitle>
          </DialogHeader>
          <ul className="list-disc space-y-2 pl-5 type-body-sm text-pretty text-ink-muted">
            <li>
              {staff.fullName} can&apos;t sign in from now on, and is signed out if they&apos;re
              signed in somewhere.
            </li>
            <li>Their sales stay on their orders and in reports.</li>
            <li>
              You can reactivate {staff.fullName} later from the Staff list. Nothing is deleted.
            </li>
          </ul>
          <DialogFooter>
            <DialogClose
              render={
                <Button type="button" variant="secondary" disabled={deactivateMutation.isPending} />
              }
            >
              Cancel
            </DialogClose>
            <Button
              type="button"
              variant="danger"
              disabled={deactivateMutation.isPending}
              aria-busy={deactivateMutation.isPending}
              onClick={() => deactivateMutation.mutate({ id: staff.id })}
            >
              {deactivateMutation.isPending ? "Deactivating…" : `Deactivate ${staff.fullName}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
