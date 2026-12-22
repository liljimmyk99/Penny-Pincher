import type { ComponentProps, ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { getFormats, separators } from "@/lib/format";
import { parseCents } from "@/lib/money";
import { cn } from "@/lib/utils";

type MoneyInputProps = Omit<ComponentProps<typeof Input>, "type" | "value" | "onChange" | "inputMode" | "prefix"> & {
  /** What the user typed, kept as text so "12." or "1,2" can be edited. */
  value: string;
  /** The new text and its value in integer cents (null while it isn't a valid amount). */
  onValueChange: (text: string, cents: number | null) => void;
  /** Shown before the number, hidden from assistive tech: the user's currency symbol by default, null for none. */
  prefix?: ReactNode;
  /** The prefix's own class (a refund row's "−" takes the refund colour). */
  prefixClassName?: string;
};

/**
 * A money field (#169): the shared Input with the currency symbol as a prefix and right-aligned
 * tabular numerals. It works in text and integer cents only: parsing goes through
 * lib/money.ts, never float maths. Seed it with centsToInput(cents).
 * `variant="cell"` is the quiet table-cell look (#175).
 * @param props - The text and its handler, the prefix, and anything else `Input` takes.
 * @returns The field.
 */
export function MoneyInput({
  value,
  onValueChange,
  className,
  prefix,
  prefixClassName,
  variant,
  ...props
}: MoneyInputProps) {
  const formats = getFormats();
  const shown = prefix === undefined ? formats.symbol : prefix;
  const hasPrefix = shown !== null;
  // Room for the prefix: a symbol can be up to four characters ("CA$").
  const prefixWidth = typeof shown === "string" ? Math.max(1, shown.length) : 1;
  return (
    <div data-slot="money-input" className={cn("relative w-full", className)}>
      {hasPrefix && (
        <span
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute inset-y-0 flex items-center text-sm font-semibold text-muted-foreground",
            variant === "cell" ? "left-2" : "left-3",
            prefixClassName,
          )}
        >
          {shown}
        </span>
      )}
      <Input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        placeholder={`0${separators(formats.numberFormat).decimal}00`}
        variant={variant}
        className="text-right font-semibold tabular-nums"
        style={hasPrefix ? { paddingLeft: `calc(${variant === "cell" ? "0.5rem" : "0.75rem"} + ${prefixWidth}ch + 0.25rem)` } : undefined}
        value={value}
        onChange={(e) => onValueChange(e.target.value, parseCents(e.target.value))}
        {...props}
      />
    </div>
  );
}
