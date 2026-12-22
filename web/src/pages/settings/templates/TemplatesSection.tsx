import { useId, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { AlertCircleIcon, ChevronLeft, CopyIcon, CopyPlusIcon, PencilIcon, PlusIcon, StarIcon, Trash2Icon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { errorMessage, useTemplateMutations, useTemplates, type Schemas } from "../../../api";
import { LoadError } from "../../../components/LoadError";
import { LoadingSection } from "../../../components/LoadingSection";
import { SectionCard } from "../../../components/SectionCard";
import { StatusLine } from "../../../components/StatusLine";
import { isMonth, monthName, monthOf, todayISO } from "../../../lib/dates";
import { formatCount, formatDay } from "../../../lib/format";
import { toast } from "../../../lib/toast";
import { SaveAsTemplateDialog } from "../../months/SaveAsTemplateDialog";
import { useApplyTemplate } from "../../months/useApplyTemplate";
import { invalidProps } from "../../transactions/form";
import { RenameTemplateDialog } from "./RenameTemplateDialog";
import { TemplateEditor } from "./TemplateEditor";
import { useDeleteTemplate } from "./useDeleteTemplate";
import { useDuplicateTemplate } from "./useDuplicateTemplate";

type Template = Schemas["TemplateSummary"];

/**
 * A count with the right noun.
 * @param n - How many.
 * @param one - The noun for one.
 * @param many - The noun for any other number.
 * @returns For example "3 expenses".
 */
const plural = (n: number, one: string, many: string) => `${formatCount(n)} ${n === 1 ? one : many}`;
/**
 * This month on the user's clock.
 * @returns `YYYY-MM`.
 */
const currentMonth = () => monthOf(todayISO());

/**
 * Settings › Templates (#257, #345): the list (name, Default badge, item
 * counts), New template and Save a month as template; a template opens in a
 * detail view (`?template=<id>`) with Rename, Apply to month and its items.
 * Delete has no confirm: the toast offers Undo (root AGENTS.md §10).
 * @returns The list, or the detail view when the address names a template that exists.
 */
export function TemplatesSection() {
  const list = useTemplates();
  const [params, setParams] = useSearchParams();
  const selected = list.data?.find((t) => t.id === params.get("template"));
  /**
   * Opens a template by putting it in the address.
   * @param id - The template's id, or null for the list.
   */
  const open = (id: string | null) => setParams(id ? { template: id } : {});

  if (selected) return <TemplateDetail key={selected.id} template={selected} onOpen={open} onBack={() => open(null)} />;
  return <TemplateList list={list} onOpen={open} />;
}

/**
 * The list of templates and the two ways to make one.
 * @param props - The templates query, and what opening one does.
 * @returns The card.
 */
function TemplateList({ list, onOpen }: { list: ReturnType<typeof useTemplates>; onOpen: (id: string) => void }) {
  const { setDefault } = useTemplateMutations();
  const { deleteTemplate } = useDeleteTemplate();
  const { duplicateTemplate, pendingId: duplicating } = useDuplicateTemplate();
  const [creating, setCreating] = useState(false);
  const [month, setMonth] = useState(currentMonth());
  const [saving, setSaving] = useState(false);

  let body;
  if (list.isPending) body = <LoadingSection label="templates" className="px-5" />;
  else if (list.isError)
    body = (
      <LoadError
        className="mx-5 w-auto"
        message={`Couldn’t load your templates. ${errorMessage(list.error)}`}
        onRetry={() => void list.refetch()}
      />
    );
  else if (list.data.length === 0)
    body = <StatusLine inset>No templates yet. Create one, or save a month as a template.</StatusLine>;
  else
    body = (
      <Table className="min-w-[560px]">
        <TableCaption className="sr-only">Month templates</TableCaption>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead scope="col" className="pl-5">
              Name
            </TableHead>
            <TableHead scope="col">Items</TableHead>
            <TableHead scope="col">Last edited</TableHead>
            <TableHead scope="col" className="pr-5 text-right">
              Actions
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {list.data.map((t) => (
            <TableRow key={t.id}>
              <TableHead scope="row" className="pl-5 font-semibold whitespace-normal text-foreground">
                <span className="inline-flex flex-wrap items-center gap-2">
                  <Button variant="link" className="h-auto min-h-11 p-0 font-semibold" onClick={() => onOpen(t.id)}>
                    {t.name}
                  </Button>
                  {t.is_default && <Badge variant="selected">Default</Badge>}
                </span>
              </TableHead>
              <TableCell>
                {plural(t.expense_item_count, "expense", "expenses")} · {plural(t.income_item_count, "income", "income")}
              </TableCell>
              <TableCell>{formatDay(t.updated_at)}</TableCell>
              <TableCell className="pr-5 text-right">
                <span className="inline-flex items-center gap-1">
                  {!t.is_default && (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={setDefault.isPending && setDefault.variables === t.id}
                      aria-label={`Set ${t.name} as default`}
                      onClick={() =>
                        setDefault.mutate(t.id, {
                          onSuccess: () => toast(`“${t.name}” is now the default template`),
                          onError: (err) => toast.error(`Couldn’t set the default. ${errorMessage(err)}`),
                        })
                      }
                    >
                      <StarIcon aria-hidden="true" />
                      Set default
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={duplicating === t.id}
                    aria-label={`Duplicate ${t.name}`}
                    onClick={() => void duplicateTemplate(t)}
                  >
                    <CopyPlusIcon aria-hidden="true" />
                    Duplicate
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="hover:bg-danger-alert hover:text-danger-alert-foreground"
                    aria-label={`Delete ${t.name}`}
                    onClick={() => void deleteTemplate(t)}
                  >
                    <Trash2Icon aria-hidden="true" />
                  </Button>
                </span>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    );

  return (
    <SectionCard
      flush
      title="Month templates"
      description="The default template is offered first when you start a new month. Deleting one can be undone from the message that follows."
      action={
        <Button className="min-h-11" size="sm" disabled={creating} onClick={() => setCreating(true)}>
          <PlusIcon aria-hidden="true" />
          New template
        </Button>
      }
    >
      {creating && <NewTemplateForm onCancel={() => setCreating(false)} onCreated={(t) => onOpen(t.id)} />}
      {body}
      <div className="flex flex-wrap items-end gap-3 px-5">
        <MonthField label="Month to save" value={month} onChange={setMonth} />
        <Button variant="outline" disabled={!isMonth(month)} onClick={() => setSaving(true)}>
          Save a month as template
        </Button>
      </div>
      {saving && isMonth(month) && (
        <SaveAsTemplateDialog
          key={month}
          month={month}
          open
          onClose={() => setSaving(false)}
          onSaved={(t) => {
            setSaving(false);
            toast(`Saved ${monthName(month)} as the template “${t.name}”`);
            onOpen(t.id);
          }}
        />
      )}
    </SectionCard>
  );
}

/**
 * A labelled month picker.
 * @param props - The label, the month (`YYYY-MM`, or "" when cleared) and `onChange`.
 * @returns The field.
 */
function MonthField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} type="month" className="w-[180px]" value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

/**
 * The inline form that creates an empty template.
 * @param props - What to do on Cancel, and with the new template.
 * @returns The form.
 */
function NewTemplateForm({ onCancel, onCreated }: { onCancel: () => void; onCreated: (t: Schemas["Template"]) => void }) {
  const id = useId();
  const { create } = useTemplateMutations();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  /** Creates the template. An empty or refused name shows an error. */
  async function submit() {
    const trimmed = name.trim();
    if (!trimmed) return setError("Enter a name.");
    setError(null);
    try {
      onCreated(await create.mutateAsync(trimmed));
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <form
      className="flex flex-col gap-2 px-5"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <Label htmlFor={id}>New template name</Label>
      <Input
        id={id}
        className="max-w-[360px]"
        value={name}
        maxLength={100}
        placeholder="e.g. Standard month"
        autoFocus
        {...invalidProps(id, error ?? undefined)}
        onChange={(e) => {
          setName(e.target.value);
          setError(null);
        }}
        onKeyDown={(e) => e.key === "Escape" && onCancel()}
      />
      {error && (
        <p id={`${id}-err`} role="alert" className="m-0 flex items-center gap-1.5 text-[13px] font-medium text-danger-alert-foreground">
          <AlertCircleIcon aria-hidden="true" className="size-4" />
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={create.isPending}>
          Create template
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/**
 * One template: Rename, Duplicate, Delete, Apply to month and its items. After applying it opens
 * that month's summary.
 * @param props - The template, what opening another one does, and the way back to the list.
 * @returns The view.
 */
function TemplateDetail({ template, onOpen, onBack }: { template: Template; onOpen: (id: string) => void; onBack: () => void }) {
  const navigate = useNavigate();
  const { deleteTemplate, pending: deleting } = useDeleteTemplate();
  const { duplicateTemplate, pendingId: duplicating } = useDuplicateTemplate();
  const [renaming, setRenaming] = useState(false);
  const [month, setMonth] = useState(currentMonth());
  const flow = useApplyTemplate(month, () => void navigate(`/summary?month=${month}`));
  const empty = template.expense_item_count + template.income_item_count === 0;

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Button variant="link" className="min-h-11 w-fit gap-1 px-0" onClick={onBack}>
        <ChevronLeft aria-hidden="true" />
        All templates
      </Button>
      <SectionCard
        title={
          <span className="inline-flex flex-wrap items-center gap-2">
            {template.name}
            {template.is_default && <Badge variant="selected">Default</Badge>}
          </span>
        }
        description={`${plural(template.expense_item_count, "expense", "expenses")} · ${plural(template.income_item_count, "income item", "income items")}. Day 31 moves to the last day of shorter months.`}
        action={
          <span className="inline-flex gap-1">
            <Button variant="ghost" size="sm" onClick={() => setRenaming(true)}>
              <PencilIcon aria-hidden="true" />
              Rename
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={duplicating === template.id}
              onClick={() => void duplicateTemplate(template).then((copy) => copy && onOpen(copy.id))}
            >
              <CopyPlusIcon aria-hidden="true" />
              Duplicate
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={deleting}
              onClick={() => void deleteTemplate(template).then((ok) => ok && onBack())}
            >
              <Trash2Icon aria-hidden="true" />
              Delete
            </Button>
          </span>
        }
        contentClassName="flex flex-wrap items-end gap-3"
      >
        <MonthField label="Month to apply to" value={month} onChange={setMonth} />
        <Button disabled={!isMonth(month) || empty || flow.pending} onClick={() => void flow.apply(template)}>
          <CopyIcon aria-hidden="true" />
          {flow.pending ? "Copying…" : "Apply to month"}
        </Button>
        {flow.error && <LoadError className="basis-full" message={flow.error} />}
        {flow.dialog}
      </SectionCard>
      <TemplateEditor key={template.id} templateId={template.id} />
      <RenameTemplateDialog key={`${template.id}-${renaming}`} open={renaming} template={template} onClose={() => setRenaming(false)} />
    </div>
  );
}
