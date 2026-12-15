import { ErrorAlert } from "../../../components/LoadError";
import { Button } from "../../../components/ui/button";
import { SavedStatus } from "../SavedStatus";

/** Error, "Saved …" status and Cancel / Save and add another / Save, shared by both entry forms. */
export function EntryFooter({
  alert,
  saved,
  pending,
  onCancel,
  onSaveAnother,
}: {
  alert: string | null;
  saved: string | null;
  pending: boolean;
  onCancel: () => void;
  onSaveAnother: () => void;
}) {
  return (
    <>
      {alert && <ErrorAlert>{alert}</ErrorAlert>}
      <SavedStatus text={saved} />
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" type="button" disabled={pending} onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="outline" type="button" disabled={pending} onClick={onSaveAnother}>
          Save and add another
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </Button>
      </div>
    </>
  );
}

/** After a failed check, focus the first invalid control once the errors are drawn. */
export function focusInvalid(form: HTMLFormElement | null) {
  setTimeout(() => form?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus());
}
