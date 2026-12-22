import { errorMessage, useTemplateMutations, type Schemas } from "../../../api";
import { toast } from "../../../lib/toast";

/**
 * Copies a template (the API names the copy) and says so; a failure is an error toast.
 * @returns `duplicateTemplate`, and `pendingId`: the id of the template being copied, else null.
 */
export function useDuplicateTemplate() {
  const { duplicate } = useTemplateMutations();
  /**
   * Copies a template and shows the toast. It never rejects.
   * @param template - The template to copy.
   * @returns The copy with its items, or null when it failed.
   */
  async function duplicateTemplate(template: Pick<Schemas["TemplateSummary"], "id" | "name">) {
    try {
      const copy = await duplicate.mutateAsync(template.id);
      toast(`Duplicated “${template.name}” as “${copy.name}”`);
      return copy;
    } catch (err) {
      toast.error(`Couldn’t duplicate “${template.name}”. ${errorMessage(err)}`);
      return null;
    }
  }
  return { duplicateTemplate, pendingId: duplicate.isPending ? duplicate.variables : null };
}
