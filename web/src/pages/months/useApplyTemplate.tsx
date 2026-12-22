import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { errorMessage, monthExpensesQuery, monthIncomeQuery, useApi, useMonthMutations, type ApplyTemplateInput } from "../../api";
import { monthName } from "../../lib/dates";
import { toast } from "../../lib/toast";
import { ApplyModeDialog } from "./ApplyModeDialog";
import { applyMessage } from "./preview";
import { requestUndo } from "./UndoApplyHost";

type Template = { id: string; name: string };

/**
 * Applying a template to a month (root AGENTS.md §6.9). The month is read
 * first: an empty one is copied into at once; one with entries asks whether to
 * add the missing items or replace the whole month. The result is a toast with
 * Undo.
 *
 * Returns `apply(template)`, its state, and the choice dialog to render
 * (`choosing` is true while it is open, so a caller's own dialog can step aside).
 * @param month - The month, `YYYY-MM`.
 * @param onApplied - Called after a template was applied, in either mode.
 * @returns The flow. `error` is what to show beside the button that called `apply`; the dialog
 *   shows its own.
 */
export function useApplyTemplate(month: string, onApplied?: () => void) {
  const api = useApi();
  const qc = useQueryClient();
  const { applyTemplate } = useMonthMutations();
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [choice, setChoice] = useState<{ template: Template; expenses: number; income: number } | null>(null);
  const [choiceError, setChoiceError] = useState<string | null>(null);

  /**
   * Applies the template and shows the toast. The toast offers Undo only when there is something to
   * undo. Rejects when the request fails.
   * @param templateId - The template's id.
   * @param mode - What happens to what the month already has.
   */
  async function run(templateId: string, mode: ApplyTemplateInput["mode"]) {
    const r = await applyTemplate.mutateAsync({ month, templateId, mode });
    const added = r.created_expense_count + r.created_income_entry_count;
    toast(applyMessage(r, monthName(month)), {
      action: added > 0 || r.restorable ? { label: "Undo", onClick: () => requestUndo(r) } : undefined,
    });
    onApplied?.();
  }

  /**
   * Starts the flow. It never rejects; a failure goes to `error`.
   * @param template - The template to apply.
   */
  async function apply(template: Template) {
    setError(null);
    setChecking(true);
    try {
      // Always fresh: a stale cache must not pass for an empty month.
      const [expenses, income] = await Promise.all([
        qc.fetchQuery({ ...monthExpensesQuery(api, month), staleTime: 0 }),
        qc.fetchQuery({ ...monthIncomeQuery(api, month), staleTime: 0 }),
      ]);
      if (expenses.length === 0 && income.length === 0) await run(template.id, "add_missing");
      else {
        setChoiceError(null);
        setChoice({ template, expenses: expenses.length, income: income.length });
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setChecking(false);
    }
  }

  /**
   * Applies the chosen template with the mode picked in the dialog, and closes it on success.
   * @param mode - The mode picked.
   */
  async function confirm(mode: ApplyTemplateInput["mode"]) {
    if (!choice) return;
    setChoiceError(null);
    try {
      await run(choice.template.id, mode);
      setChoice(null);
    } catch (err) {
      setChoiceError(errorMessage(err));
    }
  }

  const dialog = choice && (
    <ApplyModeDialog
      month={month}
      template={choice.template.name}
      expenses={choice.expenses}
      income={choice.income}
      pending={applyTemplate.isPending}
      error={choiceError}
      onConfirm={(mode) => void confirm(mode)}
      onCancel={() => setChoice(null)}
    />
  );
  return { apply, pending: checking || applyTemplate.isPending, error, dialog, choosing: choice !== null };
}
