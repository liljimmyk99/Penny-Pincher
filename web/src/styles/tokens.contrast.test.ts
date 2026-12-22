/**
 * Contrast of every colour pair the design system promises (web/AGENTS.md, Design system):
 * text 4.5:1, large text, bars and control borders 3:1, in the dark palette (the app is dark only).
 * Reads the literal hex values from tokens.css, so a changed token is checked here.
 */
/// <reference types="node" />
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Read from disk: Vitest runs with `css: false`, which empties CSS imports, ?raw included.
// Vitest runs from web/.
const tokensCss = readFileSync(resolve(process.cwd(), "src/styles/tokens.css"), "utf8");

type Palette = Record<string, string>;

/**
 * The six-digit hex colours in a block of CSS variables. Other values are skipped.
 * @param block - The declarations.
 * @returns Colour by variable name, without the `--`.
 */
function hexValues(block: string): Palette {
  const out: Palette = {};
  for (const [, name, hex] of block.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-f]{6})\b/gi)) out[name] = hex;
  return out;
}

/**
 * The body of a top-level CSS rule. Throws when it isn't there.
 * @param css - The stylesheet's text.
 * @param selector - The rule's selector, with its opening brace if that helps to find it.
 * @returns The text between the braces.
 */
function block(css: string, selector: string): string {
  const start = css.indexOf(selector);
  if (start < 0) throw new Error(`no ${selector} block in tokens.css`);
  const open = css.indexOf("{", start);
  return css.slice(open + 1, css.indexOf("\n}", open));
}

const dark = hexValues(block(tokensCss, ":root {"));

/**
 * WCAG relative luminance.
 * @param hex - The colour as `#rrggbb`.
 * @returns 0 (black) to 1 (white).
 */
function luminance(hex: string): number {
  const channel = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

/**
 * WCAG contrast ratio; the order doesn't matter.
 * @param a - One colour, `#rrggbb`.
 * @param b - The other colour, `#rrggbb`.
 * @returns 1 to 21.
 */
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** [foreground, background] token names. */
const TEXT: [string, string][] = [
  ["foreground", "background"],
  ["foreground", "card"],
  ["foreground", "muted"],
  ["card-foreground", "card"],
  ["popover-foreground", "popover"],
  ["secondary-foreground", "secondary"],
  ["accent-foreground", "accent"],
  ["muted-foreground", "background"],
  ["muted-foreground", "card"],
  ["muted-foreground", "muted"],
  ["primary-foreground", "primary"],
  ["primary-foreground", "primary-hover"],
  ["destructive-foreground", "destructive"],
  ["destructive-foreground", "destructive-hover"],
  ["success-foreground", "success"],
  ["success-foreground", "success-hover"],
  ["sidebar-foreground", "sidebar"],
  ["sidebar-foreground", "sidebar-accent"],
  ["sidebar-muted-foreground", "sidebar"],
  ["sidebar-primary-foreground", "sidebar-primary"],
  ["sidebar-accent-foreground", "sidebar-accent"],
  ["brand-on-sidebar", "sidebar"],
  ["sidebar", "sidebar-foreground"], // the current page's pill
  ["on-brand", "brand"],
  ["income", "card"],
  ["income", "background"],
  ["saving-text", "card"],
  ["saving-text", "background"],
  ["spent", "card"],
  ["spent", "background"],
  ["refund-text", "card"],
  ["refund-text", "refund-row"],
  ["refund-text", "refund-pill"],
  ["unconfirmed-text", "card"],
  ["unconfirmed-text", "unconfirmed-tint"],
  ["unconfirmed-text", "unconfirmed-pill"],
  ["foreground", "unconfirmed-tint"],
  ["foreground", "refund-row"],
  ["danger-alert-text", "danger-alert-bg"],
  ["danger-alert-line", "card"], // the overspent figure on Summary
  ["status-alert-text", "status-alert-bg"],
  ["status", "card"],
  ["status", "background"],
  ["info-alert-text", "info-alert-bg"],
  ["selected-foreground", "selected"],
  ["saving-text", "saving-pill"], // the saving badge (#170)
  ["income", "refund-pill"], // the income badge (#170)
  ["toast-foreground", "toast"],
  ["link", "card"],
  ["link", "background"],
  ["link-hover", "card"],
  ["worse", "card"],
  ["better", "card"],
];

/**
 * Bars and focus rings against the card they sit on.
 * Not listed, on purpose (same as v1; see web/AGENTS.md, Design system):
 * - `input` (field borders): fields are also found by their label and their card fill
 *   on the page colour.
 */
const NON_TEXT: [string, string][] = [
  ["ring", "card"],
  ["ring", "background"],
  ["danger-alert-line", "card"],
  ["saving-bar", "card"],
  ["spent", "card"],
  ["income", "card"],
  ["status", "card"],
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((n): [string, string] => [`chart-${n}`, "card"]),
];

describe("dark tokens", () => {
  const palette = dark;
  it.each(TEXT)("%s on %s is at least 4.5:1", (fg, bg) => {
    expect(palette[fg], fg).toBeDefined();
    expect(palette[bg], bg).toBeDefined();
    expect(contrast(palette[fg], palette[bg])).toBeGreaterThanOrEqual(4.5);
  });

  it.each(NON_TEXT)("%s against %s is at least 3:1", (fg, bg) => {
    expect(palette[fg], fg).toBeDefined();
    expect(palette[bg], bg).toBeDefined();
    expect(contrast(palette[fg], palette[bg])).toBeGreaterThanOrEqual(3);
  });
});
