import { ApiError, applyFieldErrors, type FormFieldError } from "@solid-tech/api-client";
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
const sampleProblem = new ApiError(400, {
  title: "Bad Request",
  status: 400,
  code: "VALIDATION_FAILED",
  errors: [
    { field: "name", message: "Fill this in." },
    { field: "variants[0].price", message: "Enter more than 0." },
  ],
});

// Form path → the input's id and label, so the summary can link to each field.
const fields: Record<string, { id: string; label: string }> = {
  name: { id: "sample-name", label: "Product name" },
  "variants.0.price": { id: "sample-price", label: "Price" },
};

const toSummary = (errors: FormFieldError[]): ErrorSummaryItem[] =>
  errors.map(({ name, message }) => ({ ...(fields[name] ?? { label: name }), message }));

// A real form wired the way every form handles a VALIDATION_FAILED problem: the mutation's
// onError calls applyFieldErrors, and the summary lists what it set. Saving here "sends" the
// sample problem instead of calling the API.
export function FieldErrorsSample() {
  const form = useForm<SampleProduct>({
    defaultValues: { name: "", variants: [{ price: "0" }] },
  });
  const [summary, setSummary] = useState<ErrorSummaryItem[]>([]);
  const { errors } = form.formState;

  const onSubmit = () => setSummary(toSummary(applyFieldErrors(sampleProblem, form.setError)));
  const clear = () => {
    form.reset();
    setSummary([]);
  };

  return (
    <form
      noValidate
      onSubmit={form.handleSubmit(onSubmit)}
      className="flex max-w-md flex-col gap-6"
    >
      <ErrorSummary items={summary} />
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
        <Button type="button" variant="secondary" onClick={clear}>
          Clear errors
        </Button>
      </div>
    </form>
  );
}
