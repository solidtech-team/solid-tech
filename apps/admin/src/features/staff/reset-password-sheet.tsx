import { zodResolver } from "@hookform/resolvers/zod";
import {
  applyFieldErrors,
  getListStaffAccountsQueryKey,
  problemNotice,
  useResetStaffPassword,
  type FormFieldError,
  type ProblemNotice,
  type StaffAccount,
} from "@solid-tech/api-client";
import { ResetStaffPasswordRequest } from "@solid-tech/api-client/zod";
import { Button } from "@solid-tech/ui/components/button";
import { Callout, CalloutDescription, CalloutTitle } from "@solid-tech/ui/components/callout";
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
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2Icon, EyeIcon, EyeOffIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import * as z from "zod";
import { PasswordChecklist } from "@/components/password-checklist";
import { CopyLine } from "@/features/staff/copy-line";
import { hasRequiredPasswordClasses, isPasswordWithinByteLimit } from "@/lib/password-rules";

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

type ResetPasswordValues = z.infer<typeof resetPasswordSchema>;

const inputId = "staff-temporary-password";

const toSummary = (errors: FormFieldError[]): ErrorSummaryItem[] =>
  errors.map(({ message }) => ({ id: inputId, message }));

export function ResetPasswordSheet({
  staff,
  onOpenChange,
}: {
  staff: StaffAccount | null;
  onOpenChange: (open: boolean) => void;
}) {
  const open = staff != null;
  const queryClient = useQueryClient();
  const [showPassword, setShowPassword] = useState(false);
  const [savedTemporaryPassword, setSavedTemporaryPassword] = useState<string | null>(null);
  const [summary, setSummary] = useState<{ items?: ErrorSummaryItem[]; notice?: ProblemNotice }>(
    {},
  );

  const form = useForm<ResetPasswordValues>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { temporaryPassword: "" },
  });

  useEffect(() => {
    if (open) {
      form.reset({ temporaryPassword: "" });
      setShowPassword(false);
      setSavedTemporaryPassword(null);
      setSummary({});
    } else {
      setSavedTemporaryPassword(null);
    }
  }, [open, staff?.id, form]);

  const resetMutation = useResetStaffPassword({
    mutation: {
      onSuccess: async (_updated, variables) => {
        await queryClient.invalidateQueries({ queryKey: getListStaffAccountsQueryKey() });
        setSavedTemporaryPassword(variables.data.temporaryPassword);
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

  const watchedPassword = form.watch("temporaryPassword");
  const { errors } = form.formState;

  const submitForm = form.handleSubmit((values) => {
    if (!staff) return;
    setSummary({});
    resetMutation.mutate({
      id: staff.id,
      data: { temporaryPassword: values.temporaryPassword },
    });
  });

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right">
        <SheetHeader>
          <SheetTitle>Reset password</SheetTitle>
        </SheetHeader>

        {savedTemporaryPassword != null && staff != null ? (
          <div className="flex flex-1 flex-col overflow-hidden">
            <div className="flex flex-1 flex-col gap-6 overflow-y-auto overscroll-contain p-6">
              <Callout tone="success">
                <CheckCircle2Icon strokeWidth={2} />
                <CalloutTitle>Temporary password saved</CalloutTitle>
                <CalloutDescription>
                  Share it with {staff.fullName}. They must choose a new password at their next
                  sign-in.
                </CalloutDescription>
              </Callout>

              <FieldGroup>
                <Field>
                  <FieldLabel>Temporary password for @{staff.username}</FieldLabel>
                  <CopyLine
                    value={savedTemporaryPassword}
                    label={`Temporary password for ${staff.username}`}
                  />
                  <FieldDescription>
                    This password is only shown once here. Close this panel after handing it over.
                  </FieldDescription>
                </Field>
              </FieldGroup>
            </div>

            <SheetFooter>
              <Button type="button" onClick={() => onOpenChange(false)}>
                Done
              </Button>
            </SheetFooter>
          </div>
        ) : (
          <form
            id="reset-password-form"
            noValidate
            onSubmit={submitForm}
            className="flex flex-1 flex-col overflow-hidden"
          >
            <div className="flex flex-1 flex-col gap-6 overflow-y-auto overscroll-contain p-6">
              <p className="type-body-sm text-pretty text-ink-muted">
                Set a temporary password for{" "}
                <span className="font-semibold text-ink">{staff?.fullName}</span>. At their next
                sign-in, they must pick a new password that is different from this one.
              </p>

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
                <Field data-invalid={!!errors.temporaryPassword}>
                  <FieldLabel htmlFor={inputId}>Temporary password</FieldLabel>
                  <div className="relative">
                    <Input
                      id={inputId}
                      type={showPassword ? "text" : "password"}
                      autoComplete="new-password"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      aria-invalid={!!errors.temporaryPassword}
                      className="pr-12"
                      {...form.register("temporaryPassword")}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      aria-controls={inputId}
                      onClick={() => setShowPassword((shown) => !shown)}
                      className="absolute top-0 right-0 text-ink-muted hover:bg-transparent hover:text-ink"
                    >
                      {showPassword ? <EyeOffIcon strokeWidth={2} /> : <EyeIcon strokeWidth={2} />}
                    </Button>
                  </div>
                  <FieldError errors={[errors.temporaryPassword]} />
                  <PasswordChecklist value={watchedPassword} />
                </Field>
              </FieldGroup>
            </div>

            <SheetFooter>
              <Button
                type="button"
                variant="secondary"
                disabled={resetMutation.isPending}
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={resetMutation.isPending}
                aria-busy={resetMutation.isPending}
              >
                {resetMutation.isPending ? "Saving…" : "Set temporary password"}
              </Button>
            </SheetFooter>
          </form>
        )}
      </SheetContent>
    </Sheet>
  );
}
