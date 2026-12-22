import {
  DEFAULT_FORMATS,
  formatCount,
  formatDate,
  formatDateTime,
  formatPercent,
  formatShortDate,
  formatsFrom,
  firstDayOfWeek,
  setFormats,
  type Formats,
} from "./format";
import { centsToInput, formatCents, parseCents } from "./money";
import { formatTaxRate } from "./taxRate";

/**
 * The default formats with some fields changed.
 * @param over - The fields to change.
 * @returns A complete set of formats.
 */
const f = (over: Partial<Formats>): Formats => ({ ...DEFAULT_FORMATS, ...over });
const NNBSP = " ";

describe("money in each number format", () => {
  it.each([
    ["comma_dot", "$1,234,567.89", "−$5.00"],
    ["dot_comma", "$1.234.567,89", "−$5,00"],
    ["space_comma", `$1${NNBSP}234${NNBSP}567,89`, "−$5,00"],
  ] as const)("%s", (numberFormat, big, negative) => {
    const formats = f({ numberFormat });
    expect(formatCents(123456789, { formats })).toBe(big);
    expect(formatCents(-500, { formats })).toBe(negative);
    expect(formatCents(0, { formats })).toBe(numberFormat === "comma_dot" ? "$0.00" : "$0,00");
  });

  it("uses the chosen symbol, signs and hidden symbol", () => {
    const formats = f({ symbol: "CA$" });
    expect(formatCents(1250, { formats })).toBe("CA$12.50");
    expect(formatCents(1250, { formats, showPlus: true })).toBe("+CA$12.50");
    expect(formatCents(1250, { formats, hideSymbol: true })).toBe("12.50");
  });

  it("follows the current formats once they are set", () => {
    setFormats(f({ symbol: "€", numberFormat: "dot_comma" }));
    expect(formatCents(123456)).toBe("€1.234,56");
    expect(formatCount(1214)).toBe("1.214");
    expect(formatTaxRate(100000, 76600)).toBe("23,4%");
  });
});

describe("typing amounts in each number format", () => {
  it.each([
    ["comma_dot", "1,234.56", 123456],
    ["comma_dot", "$12.5", 1250],
    ["dot_comma", "1.234,56", 123456],
    ["dot_comma", "12,5", 1250],
    ["dot_comma", "12.50", 1250], // a point before two digits is still decimals
    ["dot_comma", "1.234", 123400],
    ["dot_comma", "€ 1.234,56", 123456],
    ["space_comma", "1 234,56", 123456],
    ["space_comma", "−24,99", -2499],
  ] as const)("%s reads %s", (numberFormat, text, cents) => {
    expect(parseCents(text, f({ numberFormat, symbol: "€" }))).toBe(cents);
  });

  it("rejects what isn't an amount", () => {
    expect(parseCents("12,345", f({ numberFormat: "dot_comma" }))).toBeNull(); // three decimals
    expect(parseCents("abc", f({}))).toBeNull();
  });

  it("seeds fields with the decimal separator", () => {
    expect(centsToInput(123456, f({ numberFormat: "dot_comma" }))).toBe("1234,56");
    expect(centsToInput(-500, f({}))).toBe("-5.00");
  });
});

describe("dates", () => {
  it.each([
    ["mdy", "12/31/2026", "Dec 31"],
    ["dmy", "31/12/2026", "31 Dec"],
    ["iso", "2026-12-31", "12-31"],
  ] as const)("%s", (dateFormat, full, short) => {
    expect(formatDate("2026-12-31", f({ dateFormat }))).toBe(full);
    expect(formatShortDate("2026-12-31", f({ dateFormat }))).toBe(short);
  });

  it("writes an instant in local time with the date format", () => {
    const local = new Date(2026, 2, 4, 15, 7).toISOString();
    expect(formatDateTime(local, f({ dateFormat: "dmy" }))).toBe("04/03/2026, 3:07 PM");
    expect(formatDateTime(new Date(2026, 2, 4, 0, 5).toISOString(), f({}))).toBe("03/04/2026, 12:05 AM");
  });
});

describe("other formats", () => {
  it("groups counts and writes percents", () => {
    expect(formatCount(1214, f({ numberFormat: "space_comma" }))).toBe(`1${NNBSP}214`);
    expect(formatPercent(0.2346, 1, f({}))).toBe("23.5%");
  });

  it("reads the week start and maps preferences", () => {
    expect(firstDayOfWeek(f({ weekStart: "monday" }))).toBe(1);
    expect(firstDayOfWeek(f({}))).toBe(0);
    expect(
      formatsFrom({ currency_symbol: "£", number_format: "dot_comma", date_format: "iso", week_start: "monday", show_cents: false }),
    ).toEqual({ symbol: "£", numberFormat: "dot_comma", dateFormat: "iso", weekStart: "monday", showCents: false });
  });
});
