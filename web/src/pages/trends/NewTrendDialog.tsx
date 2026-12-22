import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ApiError, errorMessage, findMerchant, useApi, useCategories, useSavedTrendMutations, type Schemas } from "../../api";
import { MerchantCombobox } from "../../components/MerchantCombobox";
import { FormField } from "@/components/FormField";
import { Segmented } from "@/components/Segmented";
import { Input, inputVariants } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { todayISO } from "../../lib/dates";
import { EditDialog } from "../transactions/EditDialog";
import { RANGES, type Range } from "./trends";

type MatchType = Schemas["TrendMatchType"];
type Measure = Schemas["TrendMeasure"];

const MEASURES = [
  { value: "amount", label: "Amount" },
  { value: "count", label: "Count" },
] as const;

const MATCHES: { value: MatchType; label: string }[] = [
  { value: "merchant", label: "Merchant" },
  { value: "category", label: "Category" },
  { value: "note", label: "Note contains" },
];

/** Radix Select can't hold an empty value, so "Any category" is this. */
const ANY = "any";

/**
 * "New trend", or "Edit trend" when `trend` is given: name, what to match (merchant / category / note text), for a merchant or note an
 * optional narrowing category or a split by category (never both), the time range and the measure.
 * @param props - Whether it is open, the trend to edit with its merchant's name, and the actions.
 *   `onCreated` gets the saved trend, after an edit too.
 * @returns The dialog.
 */
export function NewTrendDialog({
  open,
  onClose,
  onCreated,
  trend,
  merchantName,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (trend: Schemas["SavedTrend"]) => void;
  /** The trend to edit; the caller mounts the dialog only while editing, so its state starts from this trend. */
  trend?: Schemas["SavedTrend"];
  merchantName?: string | null;
}) {
  const api = useApi();
  const qc = useQueryClient();
  const categories = useCategories();
  const { create, update } = useSavedTrendMutations();
  const narrowed = trend && trend.match_type !== "category" ? trend.category_id : null;
  const [name, setName] = useState(trend?.name ?? "");
  const [match, setMatch] = useState<MatchType>(trend?.match_type ?? "merchant");
  const [merchant, setMerchant] = useState(merchantName ?? "");
  const [merchantId, setMerchantId] = useState<string | null>(trend?.merchant_id ?? null);
  const [categoryId, setCategoryId] = useState(trend?.match_type === "category" ? (trend.category_id ?? "") : "");
  const [text, setText] = useState(trend?.match_text ?? "");
  const [narrowId, setNarrowId] = useState(narrowed ?? ANY);
  const [split, setSplit] = useState(trend?.split_by_category ?? false);
  const [range, setRange] = useState<Range>(trend?.range ?? "last_12");
  const [since, setSince] = useState(trend?.since_date ?? "");
  const [measure, setMeasure] = useState<Measure>(trend?.measure ?? "amount");
  const saving = trend ? update : create;
  const [errors, setErrors] = useState<{ name?: string; value?: string; since?: string }>({});
  const [alert, setAlert] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);

  /**
   * Checks and saves the trend. A typed merchant name that wasn't picked from the list is looked up
   * first. After a failure the form stays, with the errors on the fields.
   */
  async function submit() {
    setAlert(null);
    const next: typeof errors = {};
    const trimmed = name.trim();
    if (!trimmed) next.name = "Enter a name for the trend.";
    let body: Schemas["SavedTrendCreate"] | null = null;
    if (match === "merchant") {
      let picked = merchantId;
      if (!picked && merchant.trim()) {
        setResolving(true);
        try {
          picked = (await findMerchant(qc, api, merchant))?.id ?? null;
        } catch (err) {
          setAlert(errorMessage(err));
          return;
        } finally {
          setResolving(false);
        }
      }
      if (!picked) next.value = merchant.trim() ? "No merchant has that name. Pick one from the list." : "Choose a merchant.";
      else body = { name: trimmed, match_type: "merchant", merchant_id: picked, measure };
    } else if (match === "category") {
      if (!categoryId) next.value = "Choose a category.";
      else body = { name: trimmed, match_type: "category", category_id: categoryId, measure };
    } else if (!text.trim()) next.value = "Enter the text to look for.";
    else body = { name: trimmed, match_type: "note", match_text: text.trim(), measure };
    if (range === "since" && !since) next.since = "Choose the date to start from.";
    else if (range === "since" && since > todayISO()) next.since = "Choose a date that isn’t in the future.";
    setErrors(next);
    if (!body || next.name || next.since) return;
    body.range = range;
    if (range === "since") body.since_date = since;
    if (match !== "category") {
      if (narrowId !== ANY) body.category_id = narrowId;
      else if (split) body.split_by_category = true;
    }
    try {
      if (trend) {
        // A full patch: explicit nulls clear a narrowing category, a split or a since date.
        const patch: Schemas["SavedTrendUpdate"] = {
          ...body,
          category_id: body.category_id ?? null,
          split_by_category: body.split_by_category ?? false,
          since_date: body.since_date ?? null,
        };
        onCreated(await update.mutateAsync({ id: trend.id, body: patch }));
        return;
      }
      onCreated(await create.mutateAsync(body));
      setName("");
      setMerchant("");
      setMerchantId(null);
      setCategoryId("");
      setText("");
      setNarrowId(ANY);
      setSplit(false);
      setRange("last_12");
      setSince("");
    } catch (err) {
      if (err instanceof ApiError && err.details.some((d) => d.field === "name")) setErrors({ name: errorMessage(err) });
      else setAlert(errorMessage(err));
    }
  }

  return (
    <EditDialog
      open={open}
      title={trend ? "Edit trend" : "New trend"}
      description={
        trend
          ? "Change what this trend matches, its range or its measure."
          : "Track one merchant, category or note text month by month. Saved trends appear in the list."
      }
      pending={saving.isPending || resolving}
      alert={alert}
      onSubmit={() => void submit()}
      onClose={onClose}
      submitLabel={trend ? "Save changes" : "Save trend"}
    >
      <FormField label="Name" error={errors.name}>
        {(control) => <Input {...control} value={name} maxLength={100} onChange={(e) => setName(e.target.value)} />}
      </FormField>
      <FormField label="Match by">
        {(control) => (
          <Select
            value={match}
            onValueChange={(v) => {
              setMatch(v as MatchType);
              setErrors((x) => ({ ...x, value: undefined }));
            }}
          >
            <SelectTrigger {...control} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {MATCHES.map((m) => (
                <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </FormField>
      <FormField label={match === "merchant" ? "Merchant" : match === "category" ? "Category" : "Note contains"} error={errors.value}>
        {(control) =>
          match === "merchant" ? (
            <MerchantCombobox
              id={control.id}
              label="Merchant"
              className={inputVariants()}
              value={merchant}
              invalid={!!errors.value}
              describedBy={control["aria-describedby"]}
              onChange={(v) => {
                setMerchant(v);
                setMerchantId(null);
              }}
              onPick={(m) => {
                setMerchant(m.name);
                setMerchantId(m.id);
              }}
              onCommit={() => {}}
            />
          ) : match === "category" ? (
            <Select value={categoryId || undefined} onValueChange={setCategoryId}>
              <SelectTrigger {...control} className="w-full">
                <SelectValue placeholder="Choose a category…" />
              </SelectTrigger>
              <SelectContent>
                {(categories.data ?? []).map((c) => (
                  <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <Input {...control} value={text} maxLength={200} onChange={(e) => setText(e.target.value)} />
          )
        }
      </FormField>
      {match !== "category" && (
        <>
          <FormField label="Category" description={split ? "Turn off Split by category to pick one category." : undefined}>
            {(control) => (
              <Select value={narrowId} onValueChange={setNarrowId} disabled={split}>
                <SelectTrigger {...control} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ANY}>Any category</SelectItem>
                  {(categories.data ?? []).map((c) => (
                    <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </FormField>
          <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3">
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="text-sm font-semibold">Split by category</span>
              <span className="text-[13px] text-muted-foreground">
                {narrowId !== ANY ? "Choose Any category to split by category." : "Also chart the trend per category."}
              </span>
            </span>
            <Switch aria-label="Split by category" checked={split} disabled={narrowId !== ANY} onCheckedChange={setSplit} />
          </label>
        </>
      )}
      <FormField label="Time range">
        {(control) => (
          <Select
            value={range}
            onValueChange={(v) => {
              setRange(v as Range);
              setErrors((x) => ({ ...x, since: undefined }));
            }}
          >
            <SelectTrigger {...control} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {RANGES.map((r) => (
                <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </FormField>
      {range === "since" && (
        <FormField label="Since" error={errors.since}>
          {(control) => <Input {...control} type="date" value={since} max={todayISO()} onChange={(e) => setSince(e.target.value)} />}
        </FormField>
      )}
      <div className="flex flex-col gap-1.5">
        {/* The visible label; the radiogroup carries the same name. */}
        <span className="text-[13px] font-medium" aria-hidden="true">Measure</span>
        <Segmented label="Measure" value={measure} options={MEASURES} onChange={setMeasure} />
      </div>
    </EditDialog>
  );
}
