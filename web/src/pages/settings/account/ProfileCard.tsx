import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { errorMessage, fieldErrors, useMe, useUpdateMe, type Schemas } from "../../../api";
import { FormField } from "../../../components/FormField";
import { ErrorAlert } from "../../../components/LoadError";
import { SectionCard } from "../../../components/SectionCard";
import { toast } from "../../../lib/toast";

/**
 * Settings › Account › Profile: display name and email (`PATCH /v1/me`).
 * @returns The card, or null until the user has loaded.
 */
export function ProfileCard() {
  const me = useMe().data;
  // Keyed on the user, so the fields start from what is saved.
  return me ? <ProfileForm key={`${me.id}:${me.display_name}:${me.email}`} me={me} /> : null;
}

/**
 * The form itself. An emptied field is saved as none (null).
 * @param props - The signed-in user as saved.
 * @returns The card.
 */
function ProfileForm({ me }: { me: Schemas["Me"] }) {
  const [name, setName] = useState(me.display_name ?? "");
  const [email, setEmail] = useState(me.email ?? "");
  const update = useUpdateMe();
  const errors = fieldErrors(update.error);
  const fieldError = errors.display_name ?? errors.email;

  const nextName = name.trim() || null;
  const nextEmail = email.trim() || null;
  const changes: Schemas["MeUpdate"] = {};
  if (nextName !== me.display_name) changes.display_name = nextName;
  if (nextEmail !== me.email) changes.email = nextEmail;
  const dirty = Object.keys(changes).length > 0;

  /**
   * Saves the fields that changed. A failure shows under its field or above the button.
   * @param event - The form's submit event.
   */
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!dirty) return;
    update.mutate(changes, { onSuccess: () => toast("Profile saved") });
  }

  return (
    <SectionCard title="Profile" description="How your name shows in the app. Your email is for display only. Signed in on this browser.">
      <form className="flex flex-col gap-4" onSubmit={submit} noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Display name" error={errors.display_name}>
            {(control) => (
              <Input {...control} autoComplete="name" maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
            )}
          </FormField>
          <FormField label="Email" error={errors.email}>
            {(control) => (
              <Input
                {...control}
                type="email"
                autoComplete="email"
                maxLength={254}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            )}
          </FormField>
        </div>
        {update.isError && !fieldError && <ErrorAlert>{errorMessage(update.error)}</ErrorAlert>}
        <div>
          <Button type="submit" variant="success" disabled={!dirty || update.isPending}>
            {update.isPending ? "Saving…" : "Save changes"}
          </Button>
        </div>
      </form>
    </SectionCard>
  );
}
