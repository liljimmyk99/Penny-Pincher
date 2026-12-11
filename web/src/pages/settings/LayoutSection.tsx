import { useId } from "react";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { DEFAULT_PREFERENCES, errorMessage, usePreferences, useUpdatePreferences } from "../../api";
import { ErrorAlert } from "../../components/LoadError";
import { SectionCard } from "../../components/SectionCard";
import { toast } from "../../lib/toast";

/**
 * Settings › Layout (#255): "Start with nav collapsed", stored with the
 * preferences. It applies on the next load; the sidebar's chevron still
 * collapses and expands it for the current visit. No theme: always dark.
 */
export function LayoutSection() {
  const prefs = usePreferences();
  const update = useUpdatePreferences();
  const id = useId();
  const checked = (prefs.data ?? DEFAULT_PREFERENCES).nav_collapsed;

  return (
    <SectionCard title="Sidebar" description="Penny Pincher always uses its dark theme, so there’s no theme to pick.">
      <div className="flex items-center justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-0.5">
          <Label htmlFor={id} className="text-sm font-semibold">
            Start with nav collapsed
          </Label>
          <p id={`${id}-hint`} className="m-0 text-[13px] text-muted-foreground">
            Open the app with the left nav as icons only. You can still expand it anytime.
          </p>
        </div>
        <Switch
          id={id}
          aria-describedby={`${id}-hint`}
          checked={update.isPending && update.variables.nav_collapsed !== undefined ? update.variables.nav_collapsed : checked}
          disabled={prefs.isPending || update.isPending}
          onCheckedChange={(next) =>
            update.mutate(
              { nav_collapsed: next },
              { onSuccess: () => toast(next ? "The nav will start collapsed" : "The nav will start expanded") },
            )
          }
        />
      </div>
      {update.isError && <ErrorAlert>{errorMessage(update.error)}</ErrorAlert>}
    </SectionCard>
  );
}
