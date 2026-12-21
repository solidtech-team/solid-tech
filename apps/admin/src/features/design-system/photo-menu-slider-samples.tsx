import { Button } from "@solid-tech/ui/components/button";
import { Chip, ChipGroup } from "@solid-tech/ui/components/chip";
import { CountStepper } from "@solid-tech/ui/components/count-stepper";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@solid-tech/ui/components/dropdown-menu";
import { PhotoTile } from "@solid-tech/ui/components/photo-tile";
import { Slider } from "@solid-tech/ui/components/slider";
import { EllipsisIcon, StarIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";

// A drawn stand-in for a product photo: a white background shows that the edge still holds.
const samplePhoto = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="white"/><rect x="34" y="18" width="32" height="64" rx="16" fill="dimgray"/><rect x="48" y="28" width="4" height="12" rx="2" fill="white"/></svg>',
)}`;

export function PhotoTileSample() {
  return (
    <div className="flex flex-wrap items-end gap-4">
      <PhotoTile src={samplePhoto} alt="Sample mouse" className="w-32" />
      <PhotoTile src={samplePhoto} alt="Thumbnail" className="w-32 outline-2 outline-primary" />
      <PhotoTile className="w-32" />
      <PhotoTile src={samplePhoto} alt="Sample mouse, small" className="size-10 rounded-sm" />
      <PhotoTile className="size-10 rounded-sm" />
    </div>
  );
}

export function ChipSample() {
  const [value, setValue] = useState("all");
  return (
    <ChipGroup aria-label="Show" value={value} onValueChange={setValue}>
      <Chip value="all">All</Chip>
      <Chip value="out">Out of stock</Chip>
      <Chip value="reserved">Reserved</Chip>
      <Chip value="disabled" disabled>
        Not available
      </Chip>
    </ChipGroup>
  );
}

export function CountStepperSample() {
  const [count, setCount] = useState<number | null>(13);
  return (
    <div className="flex flex-wrap gap-4">
      <CountStepper
        id="sample-count"
        aria-label="Count"
        value={count}
        onValueChange={setCount}
        className="w-44"
      />
      <CountStepper
        id="sample-count-invalid"
        aria-label="Count with an error"
        aria-invalid
        value={null}
        onValueChange={() => {}}
        className="w-44"
      />
      <CountStepper
        id="sample-count-disabled"
        aria-label="Count, disabled"
        disabled
        value={13}
        onValueChange={() => {}}
        className="w-44"
      />
    </div>
  );
}

export function MenuSample() {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="secondary" size="icon-sm" aria-label="Open a menu" />}
      >
        <EllipsisIcon strokeWidth={2} aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuItem>
          <StarIcon strokeWidth={2} aria-hidden="true" />
          Make thumbnail
        </DropdownMenuItem>
        <DropdownMenuItem disabled>Not available</DropdownMenuItem>
        <DropdownMenuItem variant="danger">
          <Trash2Icon strokeWidth={2} aria-hidden="true" />
          Remove
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function SliderSample() {
  return (
    <div className="flex max-w-sm flex-col">
      <Slider aria-label="Zoom" min={1} max={3} step={0.05} defaultValue={1.5} />
      <Slider aria-label="Zoom, disabled" min={1} max={3} defaultValue={2} disabled />
    </div>
  );
}
