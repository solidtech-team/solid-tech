import {
  ApiError,
  applyFieldErrors,
  problemNotice,
  type FormFieldError,
  type ProblemNotice,
} from "@solid-tech/api-client";
import { Button } from "@solid-tech/ui/components/button";
import { ErrorSummary, type ErrorSummaryItem } from "@solid-tech/ui/components/error-summary";
import { Field, FieldError, FieldGroup, FieldLabel } from "@solid-tech/ui/components/field";
import { Input } from "@solid-tech/ui/components/input";
import { useState } from "react";
import { useForm } from "react-hook-form";

interface SampleProduct {
  name: string;
  variants: { price: string }[];
}

// What the API answers for an invalid body (see ValidationProblemTest in apps/api).
const invalidBody = new ApiError(400, {
  title: "Bad Request",
  status: 400,
  code: "VALIDATION_FAILED",
  errors: [
    { field: "name", message: "Enter a name." },
    { field: "variants[0].price", message: "Enter a price above 0." },
  ],
});

// What the API answers when a variant runs short (see BusinessProblemTest in apps/api).
const shortStock = new ApiError(409, {
  title: "Conflict",
  status: 409,
  code: "INSUFFICIENT_STOCK",
  detail: "Only 2 left",
});

// What fetch() throws when the API can't be reached.
const offline = new TypeError("Failed to fetch");

// Form path → the input's id, so the summary can link to each field.
const inputIds: Record<string, string> = {
  name: "sample-name",
  "variants.0.price": "sample-price",
};

const toSummary = (errors: FormFieldError[]): ErrorSummaryItem[] =>
  errors.map(({ name, message }) => ({ id: inputIds[name], message }));

// A real form wired the way every form handles a failed save: the mutation's onError puts field
// messages on their fields and lists them in the summary; any other problem shows its notice
// from the code table. The buttons here "send" a sample problem instead of calling the API.
export function FormErrorsSample() {
  const form = useForm<SampleProduct>({
    defaultValues: { name: "", variants: [{ price: "0" }] },
  });
  const [summary, setSummary] = useState<{ items?: ErrorSummaryItem[]; notice?: ProblemNotice }>(
    {},
  );
  const { errors } = form.formState;

  // The same handler a mutation's onError would be.
  const showProblem = (error: unknown) => {
    form.clearErrors();
    const fields = applyFieldErrors(error, form.setError);
    setSummary(
      fields.length > 0 ? { items: toSummary(fields) } : { notice: problemNotice(error, "form") },
    );
  };
  const clear = () => {
    form.reset();
    setSummary({});
  };

  return (
    <form
      noValidate
      onSubmit={form.handleSubmit(() => showProblem(invalidBody))}
      className="flex max-w-md flex-col gap-6"
    >
      <ErrorSummary {...summary}>
        {summary.notice?.kind === "offline" && (
          <Button type="button" variant="secondary" size="sm" onClick={() => showProblem(offline)}>
            Try again
          </Button>
        )}
      </ErrorSummary>
      <FieldGroup>
        <Field data-invalid={!!errors.name}>
          <FieldLabel htmlFor="sample-name">Product name</FieldLabel>
          <Input
            id="sample-name"
            placeholder="Aula F75"
            aria-invalid={!!errors.name}
            {...form.register("name")}
          />
          <FieldError errors={[errors.name]} />
        </Field>
        <Field data-invalid={!!errors.variants?.[0]?.price}>
          <FieldLabel htmlFor="sample-price">Price</FieldLabel>
          <Input
            id="sample-price"
            inputMode="decimal"
            aria-invalid={!!errors.variants?.[0]?.price}
            {...form.register("variants.0.price")}
          />
          <FieldError errors={[errors.variants?.[0]?.price]} />
        </Field>
      </FieldGroup>
      <div className="flex flex-wrap gap-3">
        <Button type="submit">Save product</Button>
        <Button type="button" variant="secondary" onClick={() => showProblem(shortStock)}>
          Save with too little stock
        </Button>
        <Button type="button" variant="secondary" onClick={() => showProblem(offline)}>
          Save while offline
        </Button>
        <Button type="button" variant="ghost" onClick={clear}>
          Clear errors
        </Button>
      </div>
    </form>
  );
}
