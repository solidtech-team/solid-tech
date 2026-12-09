import { Tabs as TabsPrimitive } from "@base-ui/react/tabs";
import { cn } from "cn";

// DESIGN.md canvas pattern "Tabs": 44px tabs in label type, ink-muted; the selected tab is
// ink with a 2px primary underline. For page tabs that change the URL, use links with
// aria-current styled the same way instead.
function Tabs({ className, ...props }: TabsPrimitive.Root.Props) {
  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      className={cn("flex flex-col gap-4", className)}
      {...props}
    />
  );
}

function TabsList({ className, ...props }: TabsPrimitive.List.Props) {
  return (
    <TabsPrimitive.List
      data-slot="tabs-list"
      className={cn("flex w-full items-end gap-1 overflow-x-auto border-b border-line", className)}
      {...props}
    />
  );
}

function TabsTrigger({ className, ...props }: TabsPrimitive.Tab.Props) {
  return (
    <TabsPrimitive.Tab
      data-slot="tabs-trigger"
      className={cn(
        "relative inline-flex h-tap-target shrink-0 cursor-pointer items-center gap-2 px-3 type-label whitespace-nowrap text-ink-muted transition-control hover:text-ink disabled:cursor-not-allowed disabled:text-ink-faint data-active:text-ink [&_svg]:size-5",
        "after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:rounded-full after:bg-primary after:opacity-0 data-active:after:opacity-100",
        className,
      )}
      {...props}
    />
  );
}

function TabsContent({ className, ...props }: TabsPrimitive.Panel.Props) {
  return (
    <TabsPrimitive.Panel
      data-slot="tabs-content"
      className={cn("outline-none", className)}
      {...props}
    />
  );
}

export { Tabs, TabsList, TabsTrigger, TabsContent };
