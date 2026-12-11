import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { AlertCircleIcon, PencilIcon, StarIcon, Trash2Icon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { errorMessage, useTemplateMutations, useTemplates, type Schemas } from "../../../api";
import { LoadError } from "../../../components/LoadError";
import { LoadingSection } from "../../../components/LoadingSection";
import { SectionCard } from "../../../components/SectionCard";
import { StatusLine } from "../../../components/StatusLine";
import { formatCount, formatDay } from "../../../lib/format";
import { toast } from "../../../lib/toast";
import { useDeleteTemplate } from "../../templates/useDeleteTemplate";

type Template = Schemas["TemplateSummary"];

const items = (t: Template) => t.expense_item_count + t.income_item_count;

/**
 * Settings › Templates (#257): the list with item counts and when each was
 * last edited; rename, set default, and delete with Undo in the toast (no
 * confirm, root AGENTS.md §10). Items are edited on the Templates screen.
 */
export function TemplatesSection() {
  const list = useTemplates();
  const { setDefault } = useTemplateMutations();
  const { deleteTemplate } = useDeleteTemplate();
  const [renaming, setRenaming] = useState<string | null>(null);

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
    body = (
      <StatusLine inset>
        No templates yet.{" "}
        <Link to="/templates" className="text-link hover:text-link-hover">
          Build one on the Templates screen
        </Link>
        .
      </StatusLine>
    );
  else
    body = (
      <Table className="min-w-[560px]">
        <TableCaption className="sr-only">Month templates</TableCaption>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead scope="col" className="pl-5">
              Name
            </TableHead>
            <TableHead scope="col" numeric>
              Items
            </TableHead>
            <TableHead scope="col">Last edited</TableHead>
            <TableHead scope="col" className="pr-5 text-right">
              Actions
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {list.data.map((t) => (
            <TemplateRow
              key={t.id}
              template={t}
              renaming={renaming === t.id}
              onStartRename={() => setRenaming(t.id)}
              onEndRename={() => setRenaming(null)}
              settingDefault={setDefault.isPending && setDefault.variables === t.id}
              onSetDefault={() =>
                setDefault.mutate(t.id, {
                  onSuccess: () => toast(`“${t.name}” is now the default template`),
                  onError: (err) => toast.error(`Couldn’t set the default. ${errorMessage(err)}`),
                })
              }
              onDelete={() => void deleteTemplate(t)}
            />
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
        <Button variant="outline" size="sm" asChild>
          <Link to="/templates">Open template editor</Link>
        </Button>
      }
    >
      {body}
    </SectionCard>
  );
}

function TemplateRow({
  template: t,
  renaming,
  onStartRename,
  onEndRename,
  settingDefault,
  onSetDefault,
  onDelete,
}: {
  template: Template;
  renaming: boolean;
  onStartRename: () => void;
  onEndRename: () => void;
  settingDefault: boolean;
  onSetDefault: () => void;
  onDelete: () => void;
}) {
  const { rename } = useTemplateMutations();
  const [draft, setDraft] = useState(t.name);
  const [error, setError] = useState<string | null>(null);
  const renameButton = useRef<HTMLButtonElement>(null);
  const wasRenaming = useRef(renaming);
  const errorId = `template-rename-error-${t.id}`;

  useEffect(() => {
    if (wasRenaming.current && !renaming) renameButton.current?.focus();
    wasRenaming.current = renaming;
  }, [renaming]);

  async function save(e: FormEvent) {
    e.preventDefault();
    const name = draft.trim();
    if (!name) return setError("Enter a name.");
    if (name === t.name) return onEndRename();
    setError(null);
    try {
      await rename.mutateAsync({ id: t.id, name });
      onEndRename();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <TableRow>
      <TableHead scope="row" className="pl-5 font-semibold whitespace-normal text-foreground">
        {renaming ? (
          <form className="flex flex-wrap items-center gap-2 py-1" onSubmit={(e) => void save(e)}>
            <Input
              className="h-9 max-w-[240px] font-normal"
              aria-label="Template name"
              value={draft}
              maxLength={100}
              autoFocus
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? errorId : undefined}
              onChange={(e) => {
                setDraft(e.target.value);
                setError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  onEndRename();
                }
              }}
            />
            <Button type="submit" variant="success" size="sm" disabled={rename.isPending}>
              Save
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={onEndRename}>
              Cancel
            </Button>
            {error && (
              <p
                id={errorId}
                role="alert"
                className="m-0 flex basis-full items-center gap-1.5 text-[13px] font-medium text-danger-alert-foreground"
              >
                <AlertCircleIcon aria-hidden="true" className="size-4" />
                {error}
              </p>
            )}
          </form>
        ) : (
          <span className="inline-flex flex-wrap items-center gap-2">
            {t.name}
            {t.is_default && <Badge variant="selected">Default</Badge>}
          </span>
        )}
      </TableHead>
      <TableCell numeric>{formatCount(items(t))}</TableCell>
      <TableCell>{formatDay(t.updated_at)}</TableCell>
      <TableCell className="pr-5 text-right">
        <span className="inline-flex items-center gap-1">
          {!t.is_default && (
            <Button variant="ghost" size="sm" disabled={settingDefault} onClick={onSetDefault} aria-label={`Set ${t.name} as default`}>
              <StarIcon aria-hidden="true" />
              Set default
            </Button>
          )}
          <Button
            ref={renameButton}
            variant="ghost"
            size="icon-sm"
            aria-label={`Rename ${t.name}`}
            disabled={renaming}
            onClick={() => {
              setDraft(t.name);
              setError(null);
              onStartRename();
            }}
          >
            <PencilIcon aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            className="hover:bg-danger-alert hover:text-danger-alert-foreground"
            aria-label={`Delete ${t.name}`}
            onClick={onDelete}
          >
            <Trash2Icon aria-hidden="true" />
          </Button>
        </span>
      </TableCell>
    </TableRow>
  );
}
