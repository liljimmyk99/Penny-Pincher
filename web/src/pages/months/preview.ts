import type { Schemas } from "../../api";
import { formatCount } from "../../lib/format";
import { templateTotals, type TemplateTotals } from "../settings/templates/totals";

type Expense = Schemas["Expense"];
type IncomeEntry = Schemas["IncomeEntry"];

export interface PreviewPaycheck {
  id: string;
  sourceName: string;
  label: string | null;
  day: number;
  netCents: number;
  /** Net from the same source and label last month, for reference; null when there was none. */
  previousCents: number | null;
}

export interface PreviewBill {
  id: string;
  merchant: string;
  categoryName: string;
  isSaving: boolean;
  day: number;
  amountCents: number;
  /** Spent at the same merchant last month (refunds included); null when nothing was. */
  previousCents: number | null;
}

export interface TemplatePreview {
  paychecks: PreviewPaycheck[];
  bills: PreviewBill[];
  totals: TemplateTotals;
  /** Last month's actual net income, spending and left over, for reference. */
  previous: { netCents: number; spentCents: number; leftOverCents: number };
}

/**
 * Whether two income labels are the same: trimmed, ignoring case, with no label equal to an empty
 * one.
 * @param a - One label.
 * @param b - The other label.
 * @returns True when they match.
 */
const sameLabel = (a: string | null, b: string | null) => (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();

/**
 * Adds up amounts, keeping "nothing" apart from zero.
 * @param values - Integer cents.
 * @returns The sum, or null when there are none.
 */
const sumOrNull = (values: number[]) => (values.length === 0 ? null : values.reduce((t, v) => t + v, 0));

/**
 * What "Start <Month> from your template?" shows: every paycheck and bill
 * the template would copy, in day order, beside last month's figures.
 * All sums are integer cents.
 * @param template - The template with its items.
 * @param categories - The user's categories.
 * @param sources - The user's income sources.
 * @param previousExpenses - Last month's expenses and refunds.
 * @param previousIncome - Last month's income entries.
 * @returns What to show. A category or source that isn't found is "—".
 */
export function templatePreview(
  template: Schemas["Template"],
  categories: Schemas["Category"][],
  sources: Schemas["IncomeSource"][],
  previousExpenses: Expense[],
  previousIncome: IncomeEntry[],
): TemplatePreview {
  const category = new Map(categories.map((c) => [c.id, c]));
  const source = new Map(sources.map((s) => [s.id, s]));
  /**
   * Items by day of the month, then in the template's own order.
   * @param items - The items; not changed.
   * @returns A new array.
   */
  const byDay = <T extends { day_of_month: number; sort_order: number }>(items: T[]) =>
    [...items].sort((a, b) => a.day_of_month - b.day_of_month || a.sort_order - b.sort_order);

  const paychecks = byDay(template.income_items).map((i) => ({
    id: i.id,
    sourceName: source.get(i.income_source_id)?.name ?? "—",
    label: i.note,
    day: i.day_of_month,
    netCents: i.net_cents,
    previousCents: sumOrNull(
      previousIncome.filter((e) => e.income_source_id === i.income_source_id && sameLabel(e.note, i.note)).map((e) => e.net_cents),
    ),
  }));
  const bills = byDay(template.expense_items).map((i) => ({
    id: i.id,
    merchant: i.merchant.name,
    categoryName: category.get(i.category_id)?.name ?? "—",
    isSaving: category.get(i.category_id)?.is_saving ?? false,
    day: i.day_of_month,
    amountCents: i.amount_cents,
    previousCents: sumOrNull(previousExpenses.filter((e) => e.merchant.id === i.merchant.id).map((e) => e.amount_cents)),
  }));

  const netCents = previousIncome.reduce((t, e) => t + e.net_cents, 0);
  const spentCents = previousExpenses.reduce((t, e) => t + e.amount_cents, 0);
  return {
    paychecks,
    bills,
    totals: templateTotals(template, categories),
    previous: { netCents, spentCents, leftOverCents: netCents - spentCents },
  };
}

/**
 * How many of the month's entries are still unconfirmed.
 * @param expenses - The month's expenses and refunds.
 * @param income - The month's income entries.
 * @returns How many, both together.
 */
export function unconfirmedCount(expenses: Expense[], income: IncomeEntry[]): number {
  return expenses.filter((e) => !e.confirmed).length + income.filter((e) => !e.confirmed).length;
}

/**
 * The newest apply that Undo would still remove or restore something for (applies come newest first).
 * @param applies - The month's applies.
 * @returns The apply, or null when there is nothing to undo.
 */
export function undoableApply(applies: Schemas["TemplateApply"][]): Schemas["TemplateApply"] | null {
  return applies.find((a) => a.unconfirmed_count > 0 || a.restorable) ?? null;
}

/**
 * The template a new month offers first: the default one (#257), else the first with items, else the first.
 * @param templates - The user's templates.
 * @returns The template, or null when there are none.
 */
export function defaultTemplate(templates: Schemas["TemplateSummary"][]): Schemas["TemplateSummary"] | null {
  return (
    templates.find((t) => t.is_default) ??
    templates.find((t) => t.expense_item_count + t.income_item_count > 0) ??
    templates[0] ??
    null
  );
}

/**
 * The toast after applying: what was added, what was already there, what a replace deleted.
 * @param r - The server's answer.
 * @param month - The month's name, as it should read.
 * @returns The parts that apply, joined with " · ".
 */
export function applyMessage(r: Schemas["TemplateApplyResult"], month: string): string {
  const added = r.created_expense_count + r.created_income_entry_count;
  const deleted = r.removed_expense_count + r.removed_income_entry_count;
  return [
    added > 0 ? `Copied ${plural(added, "item", "items")} into ${month}` : `Nothing to add to ${month}`,
    r.skipped_count > 0 && `${formatCount(r.skipped_count)} already there`,
    deleted > 0 && `deleted ${plural(deleted, "entry", "entries")}`,
  ]
    .filter(Boolean)
    .join(" · ");
}

const count = { format: formatCount };
/**
 * A count with the right noun.
 * @param n - How many.
 * @param one - The noun for one.
 * @param many - The noun for any other number.
 * @returns For example "3 items".
 */
export const plural = (n: number, one: string, many: string) => `${count.format(n)} ${n === 1 ? one : many}`;
