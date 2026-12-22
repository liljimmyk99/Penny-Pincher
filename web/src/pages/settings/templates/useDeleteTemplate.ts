import { errorMessage, useTemplateMutations, type Schemas } from "../../../api";
import { toast } from "../../../lib/toast";

/**
 * Deletes a template at once and offers Undo in the toast instead of asking
 * first (root AGENTS.md §10, #247). Undo restores it, items and all, while the
 * API still allows it; a failed delete or restore is an error toast.
 * @returns `deleteTemplate`, and `pending` while a delete runs.
 */
export function useDeleteTemplate() {
  const { remove, restore } = useTemplateMutations();
  /**
   * Deletes a template and shows the toast. It never rejects.
   * @param template - The template.
   * @returns Whether it was deleted.
   */
  async function deleteTemplate(template: Pick<Schemas["TemplateSummary"], "id" | "name">) {
    try {
      await remove.mutateAsync(template.id);
    } catch (err) {
      toast.error(`Couldn’t delete “${template.name}”. ${errorMessage(err)}`);
      return false;
    }
    toast(`Template “${template.name}” deleted`, {
      action: {
        label: "Undo",
        onClick: () =>
          restore.mutate(template.id, {
            onSuccess: (t) => toast(`Template “${t.name}” restored`),
            onError: (err) => toast.error(`Couldn’t restore “${template.name}”. ${errorMessage(err)}`),
          }),
      },
    });
    return true;
  }
  return { deleteTemplate, pending: remove.isPending };
}
