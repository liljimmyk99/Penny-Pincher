/**
 * The colours a category can take: the chart palette (tokens.css `--chart-N`)
 * as `#RRGGBB`, the form the API's `Color` schema takes. Saving's own blue is
 * left out, so no category looks like Saving in a chart.
 */
export const CATEGORY_COLORS: readonly { hex: string; name: string }[] = [
  { hex: "#2DD4BF", name: "Teal" },
  { hex: "#FBBF24", name: "Amber" },
  { hex: "#C4B5FD", name: "Lavender" },
  { hex: "#FB7185", name: "Rose" },
  { hex: "#A3E635", name: "Lime" },
  { hex: "#38BDF8", name: "Sky" },
  { hex: "#E879F9", name: "Orchid" },
  { hex: "#94A3B8", name: "Slate" },
];

/** A colour's name for labels: a palette name, "automatic" for none, else the hex. */
export function colorName(color: string | null | undefined): string {
  if (!color) return "automatic";
  return CATEGORY_COLORS.find((c) => c.hex.toLowerCase() === color.toLowerCase())?.name ?? color.toUpperCase();
}
