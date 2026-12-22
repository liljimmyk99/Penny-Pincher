import { useId, useState } from "react";
import { Input } from "@/components/ui/input";
import { errorMessage, useTemplateMutations, type Schemas } from "../../../api";
import { EditDialog, FormField } from "../../transactions/EditDialog";
import { invalidProps } from "../../transactions/form";

/**
 * The dialog that renames a template.
 * @param props - The template, whether it is open, and `onClose`, called after saving too.
 * @returns The dialog.
 */
export function RenameTemplateDialog({
  open,
  template,
  onClose,
}: {
  open: boolean;
  template: Schemas["TemplateSummary"];
  onClose: () => void;
}) {
  const id = useId();
  const { rename } = useTemplateMutations();
  const [name, setName] = useState(template.name);
  const [error, setError] = useState<string | undefined>();

  /**
   * Saves the new name. An unchanged one just closes; an empty or refused one shows under the
   * field.
   */
  async function submit() {
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Enter a name.");
      return;
    }
    if (trimmed === template.name) return onClose();
    try {
      await rename.mutateAsync({ id: template.id, name: trimmed });
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <EditDialog
      open={open}
      title="Rename template"
      description="Months already started from it keep their entries."
      pending={rename.isPending}
      alert={null}
      onSubmit={() => void submit()}
      onClose={onClose}
    >
      <FormField id={id} label="Template name" error={error} wide>
        <Input
          id={id}
          type="text"
          value={name}
          maxLength={100}
          {...invalidProps(id, error)}
          onChange={(e) => {
            setName(e.target.value);
            setError(undefined);
          }}
        />
      </FormField>
    </EditDialog>
  );
}
