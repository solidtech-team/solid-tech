import { Badge } from "@solid-tech/ui/components/badge";
import { BrandMark } from "@solid-tech/ui/components/brand-mark";
import { Button } from "@solid-tech/ui/components/button";
import {
  Callout,
  CalloutActions,
  CalloutDescription,
  CalloutTitle,
} from "@solid-tech/ui/components/callout";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@solid-tech/ui/components/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@solid-tech/ui/components/dialog";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@solid-tech/ui/components/field";
import { Input } from "@solid-tech/ui/components/input";
import { Select } from "@solid-tech/ui/components/select";
import { Textarea } from "@solid-tech/ui/components/textarea";
import { Separator } from "@solid-tech/ui/components/separator";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@solid-tech/ui/components/sheet";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@solid-tech/ui/components/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@solid-tech/ui/components/tabs";
import {
  CircleAlertIcon,
  CircleCheckIcon,
  ClockAlertIcon,
  InfoIcon,
  PlusIcon,
  TruckIcon,
} from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import tokens from "../../../../../docs/design/tokens.json";
import { FormErrorsSample } from "./form-errors-sample";
import {
  ChipSample,
  CountStepperSample,
  MenuSample,
  PhotoTileSample,
  SliderSample,
} from "./photo-menu-slider-samples";
import { NumberTableSample, PhoneNote, PriceSample, SkeletonSample } from "./price-table-samples";
import { ToastSample } from "./toast-sample";

// Every token and shared component in every state, to compare against the Design System
// (DESIGN.md). Tokens are read from docs/design/tokens.json, so this page never drifts.
export function DesignSystemPage() {
  return (
    <div className="flex flex-col gap-12">
      <header className="flex flex-col gap-2">
        <h1 className="type-page-title">Design system</h1>
        <p className="type-body-sm text-ink-muted">
          Tokens and shared components from DESIGN.md. Switch the theme in the menu under your name
          to check dark; the POS and the storefront stay light.
        </p>
      </header>

      <Section title="Brand mark">
        <div className="flex flex-wrap items-end gap-6">
          <Swatch label="Admin sidebar tile (40px on shelf-deep)">
            <BrandMark />
          </Swatch>
          <Swatch label="Top bar mark (32px on shelf-deep)">
            <div className="flex h-topbar items-center rounded-md bg-shelf-deep px-4">
              <BrandMark size="topbar" />
            </div>
          </Swatch>
        </div>
      </Section>

      <Section title="Colours">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {tokens.color.tokens.map((token) => (
            <div key={token.name} className="flex flex-col gap-2">
              <div
                className="h-16 rounded-md shadow-border"
                style={{ background: `var(--color-${token.name})` }}
              />
              <div className="flex flex-col">
                <span className="type-label">{token.name}</span>
                <span className="type-caption text-ink-muted tabular-nums">
                  {token.value.light} / {token.value.dark}
                </span>
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Type">
        <div className="flex flex-col gap-4">
          {tokens.type.groups.flatMap((group) =>
            group.styles.map((style) => (
              <div key={style.name} className="flex flex-col gap-1 border-b border-line pb-4">
                <span className="type-caption text-ink-muted">
                  {style.name} · {style.fontWeight} {style.fontSize}/{style.lineHeight}
                </span>
                <span className={`type-${style.name}`}>{style.sample}</span>
              </div>
            )),
          )}
        </div>
      </Section>

      <Section title="Space, radius and shadow">
        <div className="flex flex-col gap-2">
          {tokens.spacing.tokens.map((token) => (
            <div key={token.name} className="flex items-center gap-4">
              <span className="w-24 type-caption text-ink-muted">{token.name}</span>
              <div className="h-4 rounded-sm bg-primary" style={{ width: token.value }} />
              <span className="type-caption text-ink-muted">{token.value}</span>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-6">
          {tokens.radius.tokens.map((token) => (
            <Swatch key={token.name} label={`${token.name} ${token.value}`}>
              <div
                className="size-16 bg-primary-soft shadow-border"
                style={{ borderRadius: `var(--${token.name})` }}
              />
            </Swatch>
          ))}
          {tokens.shadow.tokens.map((token) => (
            <Swatch key={token.name} label={token.name}>
              <div
                className="size-16 rounded-md bg-surface-raised"
                style={{ boxShadow: `var(--st-${token.name})` }}
              />
            </Swatch>
          ))}
        </div>
      </Section>

      <Section title="Button">
        <div className="flex flex-wrap items-center gap-3">
          <Button>Receive stock</Button>
          <Button variant="secondary">Cancel</Button>
          <Button variant="ghost">View history</Button>
          <Button variant="danger">Cancel order</Button>
          <Button variant="link">Open product page</Button>
          <Button disabled>Out of stock</Button>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button size="lg">Charge $80.00</Button>
          <Button data-icon="inline-start">
            <PlusIcon />
            Add product
          </Button>
          <Button size="sm" variant="secondary">
            Edit
          </Button>
          <Button size="icon" variant="secondary" aria-label="Add to cart">
            <PlusIcon />
          </Button>
          <Button size="icon-sm" variant="ghost" aria-label="Delivery">
            <TruckIcon />
          </Button>
          <Button size="floating" aria-label="New product">
            <PlusIcon />
          </Button>
        </div>
      </Section>

      <Section title="Control sizes">
        <div className="grid gap-6 md:grid-cols-2">
          <ControlSizes label="Touch, storefront and POS: 44 and 36px" />
          <ControlSizes label="Admin with a mouse, from 1024px: 40 and 32px" dense />
        </div>
      </Section>

      <Section title="Badge">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="success">In stock</Badge>
          <Badge tone="warning">3 left</Badge>
          <Badge tone="danger">Out of stock</Badge>
          <Badge tone="brand">Acknowledged</Badge>
          <Badge tone="neutral" plain>
            Pickup
          </Badge>
          <Badge tone="deal">Bundle deal</Badge>
        </div>
      </Section>

      <Section title="Field">
        <FieldGroup className="max-w-md">
          <Field>
            <FieldLabel htmlFor="ds-name">Product name</FieldLabel>
            <Input id="ds-name" placeholder="Aula F75" />
            <FieldDescription>Brand first, as the maker writes it.</FieldDescription>
          </Field>
          <Field data-invalid>
            <FieldLabel htmlFor="ds-qty">Quantity</FieldLabel>
            <Input id="ds-qty" inputMode="numeric" defaultValue="0" aria-invalid />
            <FieldError>Enter at least 1.</FieldError>
          </Field>
          <Field>
            <FieldLabel htmlFor="ds-off">Supplier</FieldLabel>
            <Input id="ds-off" defaultValue="Archived supplier" disabled />
          </Field>
          <Field>
            <FieldLabel htmlFor="ds-select">Show it inside</FieldLabel>
            <Select id="ds-select" defaultValue="accessories">
              <option value="">Nothing: it’s a main category</option>
              <option value="keyboards">Keyboards</option>
              <option value="accessories">Accessories</option>
            </Select>
          </Field>
          <Field data-disabled>
            <FieldLabel htmlFor="ds-select-off">Disabled select</FieldLabel>
            <Select id="ds-select-off" defaultValue="" disabled>
              <option value="">Nothing: it’s a main category</option>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor="ds-textarea">Description (Optional)</FieldLabel>
            <Textarea id="ds-textarea" placeholder="Key specs, box contents and notes." />
          </Field>
          <Field data-invalid>
            <FieldLabel htmlFor="ds-textarea-err">Notes</FieldLabel>
            <Textarea id="ds-textarea-err" defaultValue="" aria-invalid />
            <FieldError>Enter a note.</FieldError>
          </Field>
          <Field data-disabled>
            <FieldLabel htmlFor="ds-textarea-off">Disabled notes</FieldLabel>
            <Textarea id="ds-textarea-off" defaultValue="Read-only details" disabled />
          </Field>
        </FieldGroup>
      </Section>

      <Section title="Callout">
        <div className="flex max-w-xl flex-col gap-4">
          <Callout tone="warning">
            <ClockAlertIcon aria-hidden />
            <CalloutTitle>Order ST-261209-0004 expired</CalloutTitle>
            <CalloutDescription>
              Its 30 minutes ran out, so the stock went back on sale. Ask the customer to order
              again.
            </CalloutDescription>
          </Callout>
          <Callout tone="danger">
            <CircleAlertIcon aria-hidden />
            <CalloutTitle>Not enough stock</CalloutTitle>
            <CalloutDescription>
              Only 2 of Aula F75 / Ice Blue are available. Lower the quantity, then try again.
            </CalloutDescription>
          </Callout>
          <Callout tone="success">
            <CircleCheckIcon aria-hidden />
            <CalloutTitle>Stock received</CalloutTitle>
            <CalloutDescription>12 items from Receipt R-0031 are now on hand.</CalloutDescription>
          </Callout>
          <Callout tone="quiet">
            <InfoIcon aria-hidden />
            <CalloutTitle>Pickup only</CalloutTitle>
            <CalloutDescription>This order has no delivery fee.</CalloutDescription>
            <CalloutActions>
              <Button size="sm" variant="secondary">
                Change to delivery
              </Button>
            </CalloutActions>
          </Callout>
        </div>
      </Section>

      <Section title="Form errors">
        <p className="max-w-xl type-body-sm text-ink-muted">
          Save product sends a sample VALIDATION_FAILED problem: each wrong field shows its own
          message, and the summary takes focus and links to it. Save with too little stock sends
          INSUFFICIENT_STOCK, which isn't about a field, so the summary shows its notice. Save while
          offline shows the warning with a Try again button.
        </p>
        <FormErrorsSample />
      </Section>

      <Section title="Toast">
        <p className="max-w-xl type-body-sm text-ink-muted">
          For actions with no form to show an error in. Each button sends a sample answer.
        </p>
        <ToastSample />
      </Section>

      <Section title="Price">
        <PriceSample />
      </Section>

      <Section title="Table with number columns">
        <NumberTableSample />
      </Section>

      <Section title="Skeleton">
        <SkeletonSample />
      </Section>

      <Section title="Panel and table">
        <Card>
          <CardHeader>
            <CardTitle>Low stock</CardTitle>
            <CardDescription>Variants with 5 or fewer available.</CardDescription>
          </CardHeader>
          <div className="px-6 pb-4 md:hidden">
            <PhoneNote />
          </div>
          <Table className="max-md:hidden">
            <TableHeader>
              <TableRow>
                <TableHead>Variant</TableHead>
                <TableHead>Status</TableHead>
                <TableHead numeric>Available</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>
                <TableCell>Aula F75 / Ice Blue, Reaper switch</TableCell>
                <TableCell>
                  <Badge tone="warning">3 left</Badge>
                </TableCell>
                <TableCell numeric>3</TableCell>
              </TableRow>
              <TableRow>
                <TableCell>Kemove K87 / White</TableCell>
                <TableCell>
                  <Badge tone="danger">Out of stock</Badge>
                </TableCell>
                <TableCell numeric>0</TableCell>
              </TableRow>
            </TableBody>
          </Table>
          <CardFooter className="justify-between">
            <span>Updated when stock moves.</span>
            <Button size="sm" variant="secondary">
              Receive stock
            </Button>
          </CardFooter>
        </Card>
        <Card className="max-w-sm">
          <CardHeader>
            <CardTitle>Sales today</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            <span className="type-stat">$412.50</span>
            <span className="type-khr-lg text-ink-muted">1,691,300៛</span>
          </CardContent>
        </Card>
      </Section>

      <Section title="Tabs">
        <Tabs defaultValue="details">
          <TabsList>
            <TabsTrigger value="details">Details</TabsTrigger>
            <TabsTrigger value="variants">Variants</TabsTrigger>
            <TabsTrigger value="history">Stock history</TabsTrigger>
            <TabsTrigger value="archived" disabled>
              Archived
            </TabsTrigger>
          </TabsList>
          <TabsContent value="details" className="type-body-sm text-ink-muted">
            Name, category, description and photos.
          </TabsContent>
          <TabsContent value="variants" className="type-body-sm text-ink-muted">
            Options and the price of each variant.
          </TabsContent>
          <TabsContent value="history" className="type-body-sm text-ink-muted">
            Every stock movement with its reason.
          </TabsContent>
        </Tabs>
      </Section>

      <Section title="Chip">
        <ChipSample />
      </Section>

      <Section title="Count stepper">
        <CountStepperSample />
      </Section>

      <Section title="Photo tile">
        <PhotoTileSample />
      </Section>

      <Section title="Menu">
        <MenuSample />
      </Section>

      <Section title="Slider">
        <SliderSample />
      </Section>

      <Section title="Dialog and sheet">
        <div className="flex flex-wrap gap-3">
          <Dialog>
            <DialogTrigger render={<Button variant="secondary" />}>Open a dialog</DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Cancel order ST-261209-0004?</DialogTitle>
                <DialogDescription>
                  Its stock comes back, and you record the refund in the method you pay back with.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <DialogClose render={<Button variant="secondary" />}>Keep order</DialogClose>
                <Button variant="danger">Cancel order</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          <Sheet>
            <SheetTrigger render={<Button variant="secondary" />}>Open a side sheet</SheetTrigger>
            <SheetContent>
              <SheetHeader>
                <SheetTitle>Add category</SheetTitle>
                <SheetDescription>Customers see it on the storefront.</SheetDescription>
              </SheetHeader>
              <div className="flex flex-col gap-6 p-6">
                <Field>
                  <FieldLabel htmlFor="ds-cat">Name</FieldLabel>
                  <Input id="ds-cat" placeholder="Monitor arms" />
                </Field>
              </div>
              <SheetFooter>
                <Button>Save category</Button>
              </SheetFooter>
            </SheetContent>
          </Sheet>
          <Sheet>
            <SheetTrigger render={<Button variant="secondary" />}>Open a bottom sheet</SheetTrigger>
            <SheetContent side="bottom">
              <SheetHeader>
                <SheetTitle>Aula F75</SheetTitle>
                <SheetDescription>Choose a colour and switch.</SheetDescription>
              </SheetHeader>
              <div className="p-4">
                <Button size="lg" className="w-full">
                  Add to cart · $45
                </Button>
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </Section>
    </div>
  );
}

// Both sizes side by side, whatever this screen uses: the page's own size comes from styles.css.
function ControlSizes({ label, dense }: { label: string; dense?: boolean }) {
  const [md, sm] = dense
    ? ["var(--spacing-control-md-dense)", "var(--spacing-control-sm-dense)"]
    : ["2.75rem", "2.25rem"];
  const sizes = {
    "--spacing-control-md": md,
    "--spacing-control-sm": sm,
    "--spacing-tap-target": md,
  } as CSSProperties;

  return (
    <div style={sizes} className="flex flex-col gap-2">
      <span className="type-caption text-ink-muted">{label}</span>
      <div className="flex flex-wrap items-center gap-3">
        <Button>Save</Button>
        <Button size="sm" variant="secondary">
          Edit
        </Button>
        <Input aria-label="Example field" placeholder="Text field" className="w-44" />
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-6">
      <h2 className="type-section-title">{title}</h2>
      {children}
      <Separator />
    </section>
  );
}

function Swatch({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-2">
      {children}
      <span className="type-caption text-ink-muted">{label}</span>
    </div>
  );
}
