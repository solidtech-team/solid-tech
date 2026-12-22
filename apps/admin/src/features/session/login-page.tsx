import { zodResolver } from "@hookform/resolvers/zod";
import {
  applyFieldErrors,
  getGetStaffSessionQueryKey,
  problemNotice,
  useCreateStaffSession,
  type FormFieldError,
  type ProblemNotice,
} from "@solid-tech/api-client";
import { CreateStaffSessionRequest } from "@solid-tech/api-client/zod";
import { BrandMark } from "@solid-tech/ui/components/brand-mark";
import { Button } from "@solid-tech/ui/components/button";
import { ErrorSummary, type ErrorSummaryItem } from "@solid-tech/ui/components/error-summary";
import { Field, FieldError, FieldGroup, FieldLabel } from "@solid-tech/ui/components/field";
import { Input } from "@solid-tech/ui/components/input";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { EyeIcon, EyeOffIcon } from "lucide-react";
import { useId, useState } from "react";
import { useForm } from "react-hook-form";
import * as z from "zod";

// The username is trimmed (a stray space from autofill); the password is sent exactly as typed.
const signInSchema = CreateStaffSessionRequest.extend({
  username: z
    .string()
    .trim()
    .min(1, "Enter your username.")
    .max(50, "Enter a username of up to 50 characters."),
  password: z
    .string()
    .min(1, "Enter your password.")
    .max(72, "Enter a password of up to 72 characters."),
});

type SignInValues = z.infer<typeof signInSchema>;

const inputIds: Record<string, string> = {
  username: "sign-in-username",
  password: "sign-in-password",
};

const toSummary = (errors: FormFieldError[]): ErrorSummaryItem[] =>
  errors.map(({ name, message }) => ({ id: inputIds[name], message }));

// Key Screens artboards "Staff sign in" and "Staff sign in: wrong password" (DESIGN.md "Auth
// card"). There is no sign-up and no "forgot password" flow: an admin resets passwords.
export function LoginPage({ redirectTo }: { redirectTo: string }) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const headingId = useId();
  const [showPassword, setShowPassword] = useState(false);
  const [summary, setSummary] = useState<{ items?: ErrorSummaryItem[]; notice?: ProblemNotice }>(
    {},
  );

  const form = useForm<SignInValues>({
    resolver: zodResolver(signInSchema),
    defaultValues: { username: "", password: "" },
  });
  const { errors } = form.formState;

  const signIn = useCreateStaffSession({
    mutation: {
      onSuccess: async (session) => {
        // Nothing loaded before this sign-in (maybe by someone else) carries over.
        queryClient.clear();
        queryClient.setQueryData(getGetStaffSessionQueryKey(), session);
        if (session.mustChangePassword) {
          await router.navigate({
            to: "/change-password",
            search: { redirect: redirectTo },
            replace: true,
          });
          return;
        }
        await router.navigate({ href: redirectTo, replace: true });
      },
      onError: (error) => {
        const fields = applyFieldErrors(error, form.setError);
        if (fields.length > 0) {
          setSummary({ items: toSummary(fields) });
          return;
        }
        // One generic message for a wrong password or a deactivated account; start the
        // password again, as the artboard shows.
        setSummary({ notice: problemNotice(error) });
        form.resetField("password");
        form.setFocus("password");
      },
    },
  });

  const onSubmit = form.handleSubmit((values) => {
    setSummary({});
    signIn.mutate({ data: values });
  });

  return (
    <main className="flex min-h-dvh items-center justify-center bg-surface-sunken px-4 py-8 text-ink">
      <form
        noValidate
        aria-labelledby={headingId}
        onSubmit={onSubmit}
        className="flex w-full max-w-110 flex-col gap-6 rounded-lg bg-surface-raised p-6 shadow-border md:p-8"
      >
        <div className="flex items-center gap-3">
          <BrandMark />
          <span className="flex flex-col">
            <span translate="no" className="type-label text-ink">
              Solid Tech
            </span>
            <span className="type-caption text-ink-muted">Staff</span>
          </span>
        </div>

        {/* The summary stays mounted, so its live region exists before a message arrives (and
            is announced); it only takes space once it shows something. */}
        <div>
          <h1 id={headingId} className="type-page-title text-ink">
            Sign in
          </h1>
          <ErrorSummary
            items={summary.items}
            notice={summary.notice}
            className="has-data-[slot=error-summary]:mt-6"
          />
        </div>

        <FieldGroup>
          <Field data-invalid={!!errors.username}>
            <FieldLabel htmlFor={inputIds.username}>Username</FieldLabel>
            <Input
              id={inputIds.username}
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              translate="no"
              aria-invalid={!!errors.username}
              {...form.register("username")}
            />
            <FieldError errors={[errors.username]} />
          </Field>

          <Field data-invalid={!!errors.password}>
            <FieldLabel htmlFor={inputIds.password}>Password</FieldLabel>
            <div className="relative">
              <Input
                id={inputIds.password}
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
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
            <FieldError errors={[errors.password]} />
          </Field>
        </FieldGroup>

        <Button
          type="submit"
          size="lg"
          className="w-full active:not-disabled:not-aria-disabled:scale-98"
          disabled={signIn.isPending}
          focusableWhenDisabled
          aria-busy={signIn.isPending}
        >
          {signIn.isPending ? "Signing in…" : "Sign in"}
        </Button>

        <p className="text-center type-body-sm text-ink-muted">
          Forgot your password? Ask an admin to reset it.
        </p>
      </form>
    </main>
  );
}
