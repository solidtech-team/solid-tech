import { zodResolver } from "@hookform/resolvers/zod";
import {
  applyFieldErrors,
  getGetStaffSessionQueryKey,
  problemNotice,
  useChangeOwnPassword,
  useDeleteStaffSession,
  type FormFieldError,
  type ProblemNotice,
  type StaffSession,
} from "@solid-tech/api-client";
import { ChangeStaffPasswordRequest } from "@solid-tech/api-client/zod";
import { BrandMark } from "@solid-tech/ui/components/brand-mark";
import { Button } from "@solid-tech/ui/components/button";
import { ErrorSummary, type ErrorSummaryItem } from "@solid-tech/ui/components/error-summary";
import { Field, FieldError, FieldGroup, FieldLabel } from "@solid-tech/ui/components/field";
import { Input } from "@solid-tech/ui/components/input";
import { toastNotice } from "@solid-tech/ui/components/sonner";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { EyeIcon, EyeOffIcon } from "lucide-react";
import { useId, useState } from "react";
import { useForm } from "react-hook-form";
import * as z from "zod";
import { PasswordChecklist } from "@/components/password-checklist";
import { hasRequiredPasswordClasses, isPasswordWithinByteLimit } from "@/lib/password-rules";

const changePasswordSchema = ChangeStaffPasswordRequest.extend({
  newPassword: z
    .string()
    .min(1, "Enter a new password.")
    .refine(isPasswordWithinByteLimit, "Keep passwords within 72 bytes.")
    .refine(
      hasRequiredPasswordClasses,
      "Use at least 8 characters with uppercase, lowercase, a number and a symbol.",
    ),
  confirmPassword: z.string().min(1, "Confirm your new password."),
}).refine((values) => values.newPassword === values.confirmPassword, {
  path: ["confirmPassword"],
  error: "Passwords don't match.",
});

type ChangePasswordValues = z.infer<typeof changePasswordSchema>;

const inputIds: Record<string, string> = {
  newPassword: "change-password-new",
  confirmPassword: "change-password-confirm",
};

const toSummary = (errors: FormFieldError[]): ErrorSummaryItem[] =>
  errors.map(({ name, message }) => ({ id: inputIds[name], message }));

// DESIGN.md "Screen patterns > Auth card" & "Password checklist": shown after an admin resets a
// staff member's password until they choose a new password different from the temporary one.
export function ChangePasswordPage({
  session,
  redirectTo,
}: {
  session: StaffSession;
  redirectTo: string;
}) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const navigate = useNavigate();
  const headingId = useId();
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [summary, setSummary] = useState<{ items?: ErrorSummaryItem[]; notice?: ProblemNotice }>(
    {},
  );

  const form = useForm<ChangePasswordValues>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { newPassword: "", confirmPassword: "" },
  });
  const watchedNewPassword = form.watch("newPassword");
  const { errors } = form.formState;

  const changePassword = useChangeOwnPassword({
    mutation: {
      onSuccess: async (updatedSession) => {
        queryClient.setQueryData(getGetStaffSessionQueryKey(), updatedSession);
        await router.navigate({ href: redirectTo, replace: true });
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

  const signOut = useDeleteStaffSession({
    mutation: {
      onSuccess: async () => {
        queryClient.removeQueries({ queryKey: getGetStaffSessionQueryKey() });
        await navigate({ to: "/login", replace: true });
        queryClient.clear();
      },
      onError: (error) => toastNotice(problemNotice(error)),
    },
  });

  const onSubmit = form.handleSubmit((values) => {
    setSummary({});
    changePassword.mutate({ data: { newPassword: values.newPassword } });
  });

  const isPending = changePassword.isPending || signOut.isPending;

  return (
    <main className="flex min-h-dvh items-center justify-center bg-surface-sunken px-4 py-8 text-ink">
      <form
        noValidate
        aria-labelledby={headingId}
        onSubmit={onSubmit}
        className="flex w-full max-w-110 flex-col gap-6 rounded-lg bg-surface-raised p-6 shadow-border md:p-8"
      >
        <input
          type="text"
          name="username"
          autoComplete="username"
          value={session.username}
          readOnly
          tabIndex={-1}
          aria-hidden="true"
          className="sr-only"
        />

        <div className="flex items-center gap-3">
          <BrandMark />
          <span className="flex min-w-0 flex-col">
            <span translate="no" className="truncate type-label text-ink">
              Solid Tech
            </span>
            <span className="truncate type-caption text-ink-muted">
              {session.fullName} · @{session.username}
            </span>
          </span>
        </div>

        <div>
          <h1 id={headingId} className="type-page-title text-balance text-ink">
            Choose a new password
          </h1>
          <p className="mt-2 type-body-sm text-pretty text-ink-muted">
            Hi {session.fullName}. An admin set your password. Choose one that only you know before
            you carry on.
          </p>
          <ErrorSummary
            items={summary.items}
            notice={summary.notice}
            className="has-data-[slot=error-summary]:mt-6"
          >
            {summary.notice?.kind === "offline" && (
              <Button type="button" variant="secondary" size="sm" onClick={() => void onSubmit()}>
                Try again
              </Button>
            )}
          </ErrorSummary>
        </div>

        <FieldGroup>
          <Field data-invalid={!!errors.newPassword}>
            <FieldLabel htmlFor={inputIds.newPassword}>New password</FieldLabel>
            <div className="relative">
              <Input
                id={inputIds.newPassword}
                type={showNewPassword ? "text" : "password"}
                autoComplete="new-password"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                aria-invalid={!!errors.newPassword}
                className="pr-12"
                {...form.register("newPassword")}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={showNewPassword ? "Hide password" : "Show password"}
                aria-controls={inputIds.newPassword}
                onClick={() => setShowNewPassword((shown) => !shown)}
                className="absolute top-0 right-0 text-ink-muted hover:bg-transparent hover:text-ink"
              >
                {showNewPassword ? <EyeOffIcon strokeWidth={2} /> : <EyeIcon strokeWidth={2} />}
              </Button>
            </div>
            <FieldError errors={[errors.newPassword]} />
            <PasswordChecklist value={watchedNewPassword} />
          </Field>

          <Field data-invalid={!!errors.confirmPassword}>
            <FieldLabel htmlFor={inputIds.confirmPassword}>Type it again</FieldLabel>
            <div className="relative">
              <Input
                id={inputIds.confirmPassword}
                type={showConfirmPassword ? "text" : "password"}
                autoComplete="new-password"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                aria-invalid={!!errors.confirmPassword}
                className="pr-12"
                {...form.register("confirmPassword")}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={showConfirmPassword ? "Hide password" : "Show password"}
                aria-controls={inputIds.confirmPassword}
                onClick={() => setShowConfirmPassword((shown) => !shown)}
                className="absolute top-0 right-0 text-ink-muted hover:bg-transparent hover:text-ink"
              >
                {showConfirmPassword ? <EyeOffIcon strokeWidth={2} /> : <EyeIcon strokeWidth={2} />}
              </Button>
            </div>
            <FieldError errors={[errors.confirmPassword]} />
          </Field>
        </FieldGroup>

        <div className="flex flex-col gap-2">
          <Button
            type="submit"
            size="lg"
            className="w-full active:not-disabled:not-aria-disabled:scale-98"
            disabled={isPending}
            focusableWhenDisabled
            aria-busy={changePassword.isPending}
          >
            {changePassword.isPending ? "Saving…" : "Save and continue"}
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="w-full active:not-disabled:not-aria-disabled:scale-98"
            disabled={isPending}
            onClick={() => signOut.mutate()}
          >
            Not {session.fullName}? Sign out
          </Button>
        </div>
      </form>
    </main>
  );
}
