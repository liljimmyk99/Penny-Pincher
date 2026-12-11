import { useState } from "react";
import { CheckIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { CATEGORY_COLORS, colorName } from "./colors";

const swatch = "inline-block size-4 flex-none rounded-[4px]";
/** "Automatic" has no colour of its own; charts pick one from the palette. */
const automatic = "border border-dashed border-muted-foreground";

interface Props {
  name: string;
  color: string | null | undefined;
  onChange: (color: string | null) => void;
}

/**
 * A category's colour: a swatch button that opens a palette. Picking a colour
 * (or Automatic, which clears it) saves at once and closes the palette.
 */
export function ColorPicker({ name, color, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const current = color?.toLowerCase() ?? null;

  function pick(next: string | null) {
    setOpen(false);
    if ((next?.toLowerCase() ?? null) !== current) onChange(next);
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`Colour for ${name}: ${colorName(color)}`}>
          <span aria-hidden="true" className={cn(swatch, !color && automatic)} style={color ? { background: color } : undefined} />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-3">
        <div role="group" aria-label={`Colour for ${name}`} className="grid grid-cols-3 gap-1">
          {CATEGORY_COLORS.map((c) => (
            <Option key={c.hex} label={c.name} checked={current === c.hex.toLowerCase()} color={c.hex} onPick={() => pick(c.hex)} />
          ))}
          <Option label="Automatic" checked={current === null} onPick={() => pick(null)} />
        </div>
      </PopoverContent>
    </Popover>
  );
}

function Option({ label, checked, color, onPick }: { label: string; checked: boolean; color?: string; onPick: () => void }) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      aria-pressed={checked}
      className="h-11 justify-start gap-2 px-2 font-normal"
      onClick={onPick}
    >
      <span aria-hidden="true" className={cn(swatch, !color && automatic)} style={color ? { background: color } : undefined} />
      {label}
      {checked && <CheckIcon aria-hidden="true" className="ml-auto size-4" />}
    </Button>
  );
}

/** Saving's swatch: charts always draw Saving in its own colour, so it has no palette. */
export function SavingSwatch({ name }: { name: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          className="cursor-default hover:bg-transparent"
          aria-label={`Colour for ${name}: Saving’s own colour`}
          aria-disabled="true"
          onClick={(e) => e.preventDefault()}
        >
          <span aria-hidden="true" className={swatch} style={{ background: "var(--saving-bar)" }} />
        </Button>
      </TooltipTrigger>
      <TooltipContent side="top" sideOffset={6} className="max-w-[260px]">
        Savings always use their own colour in charts.
      </TooltipContent>
    </Tooltip>
  );
}
