import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DEFAULT_PREFERENCES, errorMessage, usePreferences, useUpdatePreferences, type Schemas } from "../../api";
import { FormField } from "../../components/FormField";
import { ErrorAlert, LoadError } from "../../components/LoadError";
import { LoadingSection } from "../../components/LoadingSection";
import { SectionCard } from "../../components/SectionCard";
import { Segmented } from "../../components/Segmented";
import { formatsFrom, formatDate } from "../../lib/format";
import { formatCents } from "../../lib/money";
import { toast } from "../../lib/toast";

type Prefs = Schemas["Preferences"];
type Editable = Pick<Prefs, "currency_symbol" | "number_format" | "date_format" | "week_start" | "landing_month" | "income_view" | "open_on" | "show_cents" | "compare_last_month" | "show_unconfirmed">;

const SYMBOLS = [
  { value: "$", label: "$ US dollar" },
  { value: "€", label: "€ Euro" },
  { value: "£", label: "£ Pound" },
  { value: "¥", label: "¥ Yen" },
  { value: "CA$", label: "CA$ Canadian dollar" },
] as const;

const NUMBER_FORMATS = [
  { value: "comma_dot", label: "1,234.56" },
  { value: "dot_comma", label: "1.234,56" },
  { value: "space_comma", label: "1 234,56" },
] as const satisfies readonly { value: Prefs["number_format"]; label: string }[];

const DATE_FORMATS = [
  { value: "mdy", label: "MM/DD/YYYY" },
  { value: "dmy", label: "DD/MM/YYYY" },
  { value: "iso", label: "YYYY-MM-DD" },
] as const satisfies readonly { value: Prefs["date_format"]; label: string }[];

const WEEK_STARTS = [
  { value: "sunday", label: "Sunday" },
  { value: "monday", label: "Monday" },
] as const satisfies readonly { value: Prefs["week_start"]; label: string }[];

const LANDING = [
  { value: "current", label: "Current month" },
  { value: "last_viewed", label: "Last viewed" },
] as const satisfies readonly { value: Prefs["landing_month"]; label: string }[];

const INCOME_VIEWS = [
  { value: "gross", label: "Gross" },
  { value: "taxable", label: "Taxable" },
  { value: "net", label: "Net" },
] as const satisfies readonly { value: Prefs["income_view"]; label: string }[];

const OPEN_ON = [
  { value: "summary", label: "Summary" },
  { value: "transactions", label: "Transactions" },
  { value: "trends", label: "Trends" },
  { value: "yearly", label: "Yearly" },
] as const satisfies readonly { value: Prefs["open_on"]; label: string }[];

const KEYS = [
  "currency_symbol",
  "number_format",
  "date_format",
  "week_start",
  "landing_month",
  "income_view",
  "open_on",
  "show_cents",
  "compare_last_month",
  "show_unconfirmed",
] as const;

/**
 * Takes the editable preferences out of the full object.
 * @param p - The preferences.
 * @returns A new object with only the fields this form edits.
 */
const pick = (p: Prefs): Editable => Object.fromEntries(KEYS.map((k) => [k, p[k]])) as Editable;

/** A fixed sample, so the preview shows every part of a format. */
const SAMPLE_CENTS = 123456;
const SAMPLE_REFUND_CENTS = -1250;
const SAMPLE_DATE = "2026-12-31";

/**
 * Settings › Preferences (#256): currency symbol, number and date formats,
 * first day of week, and what Summary opens on, with a live preview. Saved
 * per user on the server; every screen redraws in the new formats.
 * @returns The form, or its loading or error state.
 */
export function PreferencesSection() {
  const prefs = usePreferences();
  if (prefs.isPending) return <LoadingSection label="preferences" rows={4} />;
  if (prefs.isError) return <LoadError message={errorMessage(prefs.error)} onRetry={() => void prefs.refetch()} />;
  return <PreferencesForm key={KEYS.map((k) => prefs.data[k]).join("|")} saved={prefs.data} />;
}

/**
 * The form itself. Nothing is saved until "Save preferences", which sends only what changed.
 * @param props - The preferences as saved.
 * @returns The form.
 */
function PreferencesForm({ saved }: { saved: Prefs }) {
  const [draft, setDraft] = useState<Editable>(() => pick(saved));
  const update = useUpdatePreferences();
  /**
   * Makes the change handler for one preference.
   * @param key - The preference.
   * @returns A function that puts a new value in the draft.
   */
  const set = <K extends keyof Editable>(key: K) => (value: Editable[K]) => setDraft((d) => ({ ...d, [key]: value }));

  const changes = Object.fromEntries(KEYS.filter((k) => draft[k] !== saved[k]).map((k) => [k, draft[k]])) as Partial<Editable>;
  const dirty = Object.keys(changes).length > 0;
  const atDefaults = KEYS.every((k) => draft[k] === DEFAULT_PREFERENCES[k]);

  const formats = formatsFrom(draft);
  const symbols = SYMBOLS.some((s) => s.value === draft.currency_symbol)
    ? SYMBOLS
    : [...SYMBOLS, { value: draft.currency_symbol, label: draft.currency_symbol }];

  /**
   * Saves the changed preferences. A failure shows above the buttons.
   * @param event - The form's submit event.
   */
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!dirty) return;
    update.mutate(changes, { onSuccess: () => toast("Preferences saved") });
  }

  return (
    <form className="flex flex-col gap-6" onSubmit={submit} noValidate>
      <SectionCard title="Formats" description="Applies to every amount and date in the app and in exports.">
        <div className="flex flex-col gap-4">
          <p
            className="m-0 rounded-md bg-muted px-3 py-2.5 text-sm"
            aria-live="polite"
            data-testid="format-preview"
          >
            <span className="text-muted-foreground">Preview: </span>
            <span className="font-semibold tabular-nums">
              {formatDate(SAMPLE_DATE, formats)} · {formatCents(SAMPLE_CENTS, { formats })} · refund{" "}
              {formatCents(SAMPLE_REFUND_CENTS, { formats })}
            </span>
            <span className="text-muted-foreground"> · week starts {formats.weekStart === "monday" ? "Monday" : "Sunday"}</span>
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Choice label="Currency symbol" value={draft.currency_symbol} options={symbols} onChange={set("currency_symbol")} />
            <Choice label="Number format" value={draft.number_format} options={NUMBER_FORMATS} onChange={set("number_format")} />
            <Choice label="Date format" value={draft.date_format} options={DATE_FORMATS} onChange={set("date_format")} />
            <Choice label="First day of week" value={draft.week_start} options={WEEK_STARTS} onChange={set("week_start")} />
          </div>
          <Toggle
            label="Show cents"
            hint="Off rounds amounts on screen. Editing keeps the cents."
            checked={draft.show_cents}
            onChange={set("show_cents")}
          />
        </div>
      </SectionCard>

      <SectionCard title="Defaults" description="What the app opens on and what it shows.">
        <div className="flex flex-col gap-5">
          <Segment
            label="Open the app on"
            hint="The first screen you see."
            value={draft.open_on}
            options={OPEN_ON}
            onChange={set("open_on")}
          />
          <Segment
            label="Default landing month"
            hint="Which month Summary opens on."
            value={draft.landing_month}
            options={LANDING}
            onChange={set("landing_month")}
          />
          <Segment
            label="Default income view on Summary"
            hint="You can still switch on the Summary page."
            value={draft.income_view}
            options={INCOME_VIEWS}
            onChange={set("income_view")}
          />
          <Toggle
            label="Compare with last month"
            hint="The change beside each category on Summary."
            checked={draft.compare_last_month}
            onChange={set("compare_last_month")}
          />
          <Toggle
            label="Show “Unconfirmed” flags"
            hint="Marks entries copied from a template that you haven’t checked."
            checked={draft.show_unconfirmed}
            onChange={set("show_unconfirmed")}
          />
        </div>
      </SectionCard>

      {update.isError && <ErrorAlert>{errorMessage(update.error)}</ErrorAlert>}
      <div className="flex flex-wrap justify-end gap-2.5">
        <Button type="button" variant="outline" disabled={atDefaults} onClick={() => setDraft(pick(DEFAULT_PREFERENCES))}>
          Reset to defaults
        </Button>
        <Button type="submit" variant="success" disabled={!dirty || update.isPending}>
          {update.isPending ? "Saving…" : "Save preferences"}
        </Button>
      </div>
    </form>
  );
}

/**
 * A labelled select.
 * @param props - The label, the value, its options and `onChange`.
 * @returns The field.
 */
function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <FormField label={label}>
      {(control) => (
        <Select value={value} onValueChange={(v) => onChange(v as T)}>
          <SelectTrigger {...control} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {options.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </FormField>
  );
}

/**
 * A preference with a few options side by side.
 * @param props - The label, a hint under it, the value, its options and `onChange`.
 * @returns The row.
 */
function Segment<T extends string>({
  label,
  hint,
  value,
  options,
  onChange,
}: {
  label: string;
  hint: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="text-sm font-semibold">{label}</span>
        <span className="text-[13px] text-muted-foreground">{hint}</span>
      </div>
      <Segmented label={label} value={value} options={options} onChange={onChange} />
    </div>
  );
}

/**
 * An on/off preference.
 * @param props - The label, a hint under it, whether it is on, and `onChange`.
 * @returns The row.
 */
function Toggle({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3">
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="text-sm font-semibold">{label}</span>
        <span className="text-[13px] text-muted-foreground">{hint}</span>
      </span>
      <Switch aria-label={label} checked={checked} onCheckedChange={onChange} />
    </label>
  );
}
