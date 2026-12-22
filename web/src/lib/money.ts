import { getFormats, groupDigits, separators, type Formats } from "./format";

/**
 * The one place integer cents become display strings, in the user's currency
 * symbol and number format (lib/format.ts, #256).
 * Money is always integer cents; never do arithmetic on the formatted result.
 */

const MINUS = "−"; // typographic minus, matches the +/− change indicators

export interface FormatOptions {
  /** Prefix positive amounts with "+" (zero never gets a sign). Default false. */
  showPlus?: boolean;
  /** Omit the currency symbol. Default false. */
  hideSymbol?: boolean;
  /** Formats other than the user's current ones (the Preferences preview). */
  formats?: Formats;
}

/**
 * 123456 -> "$1,234.56" (or "€1.234,56"; "$1,235" with cents hidden), -500 -> "−$5.00". Throws on non-integer input.
 * @param cents - The amount in integer cents; negative for a refund or a loss.
 * @param options - Sign, symbol and format overrides.
 * @returns The display string. With cents hidden it is rounded to the nearest whole unit, halves
 *   away from zero.
 */
export function formatCents(cents: number, options: FormatOptions = {}): string {
  if (!Number.isSafeInteger(cents)) {
    throw new RangeError(`formatCents expects integer cents, got ${cents}`);
  }
  const f = options.formats ?? getFormats();
  const abs = Math.abs(cents);
  // Cents hidden (Preferences): round the magnitude half up, so halves go away from zero.
  const shown = f.showCents ? abs : Math.floor((abs + 50) / 100) * 100;
  const whole = groupDigits(Math.trunc(shown / 100), f.numberFormat);
  const fraction = f.showCents ? separators(f.numberFormat).decimal + String(shown % 100).padStart(2, "0") : "";
  // A figure that rounds to zero gets no sign ("$0", never "−$0").
  const sign = shown === 0 ? "" : cents < 0 ? MINUS : options.showPlus ? "+" : "";
  const symbol = options.hideSymbol ? "" : f.symbol;
  return `${sign}${symbol}${whole}${fraction}`;
}

/**
 * Puts typed text into the canonical form the parser reads: "," groups, "." decimals.
 * @param text - The trimmed text, already without a currency symbol.
 * @param f - The formats that say which character marks decimals.
 * @returns The rewritten text, or "invalid" (which the parser rejects) when the commas can't be
 *   read as one decimal mark.
 */
function canonical(text: string, f: Formats): string {
  const { decimal } = separators(f.numberFormat);
  if (decimal === ".") return text;
  // 1.234,56 or 1 234,56: drop the grouping, then the decimal comma becomes a point.
  // With no comma, a lone point before one or two digits is still read as decimals ("12.5").
  if (!text.includes(",") && /^[^.]*\.\d{1,2}$/.test(text)) return text;
  // Here a comma only ever marks decimals: one at most, with up to two digits after it.
  const commas = text.split(",").length - 1;
  if (commas > 1 || (commas === 1 && !/,\d{0,2}$/.test(text))) return "invalid";
  const grouped = text.replace(/[.\s\u202f\u00a0]/g, (sep, i) => (/\d{3}(?!\d)/.test(text.slice(i + 1, i + 4)) ? "," : sep));
  return grouped.replace(/,(\d{0,2})$/, ".$1");
}

const MONEY_INPUT = /^([+-]?)\$?(\d{1,3}(?:,\d{3})+|\d*)(?:\.(\d{0,2}))?$/;
const MAX_CENTS = Number.MAX_SAFE_INTEGER;

/**
 * Parses what a user typed into a money field into integer cents, without
 * floating-point arithmetic: "12", "12.5", "$1,234.56", ".99", "−24.99".
 * Returns null for anything else (empty, letters, more than two decimals).
 * @param input - The typed text, in the user's number format. The currency symbol is optional.
 * @param f - The formats to read it with; the user's current ones by default.
 * @returns Integer cents, negative with a leading minus, or null when it isn't an amount.
 */
export function parseCents(input: string, f: Formats = getFormats()): number | null {
  let text = input.trim().replace(/^[−–]/, "-");
  // The user's symbol (any length, e.g. "CA$") or "$", after an optional sign.
  for (const symbol of [f.symbol, "$"]) {
    const at = text.replace(/^[+-]?\s*/, "");
    if (symbol && at.startsWith(symbol)) {
      text = text.slice(0, text.length - at.length).trim() + at.slice(symbol.length).trim();
      break;
    }
  }
  text = canonical(text, f);
  const match = MONEY_INPUT.exec(text);
  if (!match) return null;
  const [, sign, wholeRaw, fractionRaw] = match;
  const whole = wholeRaw.replaceAll(",", "");
  if (whole === "" && !fractionRaw) return null;
  const cents = Number(whole || "0") * 100 + Number((fractionRaw ?? "").padEnd(2, "0"));
  if (!Number.isSafeInteger(cents) || cents > MAX_CENTS) return null;
  return sign === "-" && cents !== 0 ? -cents : cents;
}

/**
 * Integer cents back to an editable field value: 123456 -> "1234.56" (or "1234,56"), -500 -> "-5.00".
 * Always shows two decimals, even when the user hides cents. Throws on non-integer input.
 * @param cents - The amount in integer cents.
 * @param f - The formats to use; the user's current ones by default.
 * @returns Text that `parseCents` reads back to the same amount: no symbol and no grouping.
 */
export function centsToInput(cents: number, f: Formats = getFormats()): string {
  if (!Number.isSafeInteger(cents)) {
    throw new RangeError(`centsToInput expects integer cents, got ${cents}`);
  }
  const abs = Math.abs(cents);
  const { decimal } = separators(f.numberFormat);
  return `${cents < 0 ? "-" : ""}${Math.trunc(abs / 100)}${decimal}${String(abs % 100).padStart(2, "0")}`;
}
