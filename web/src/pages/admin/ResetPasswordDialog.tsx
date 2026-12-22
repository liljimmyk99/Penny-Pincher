import { useState, type FormEvent } from "react";
import { ApiError, errorMessage, fieldErrors, useResetUserPassword, type Schemas } from "../../api";
import { CircleAlert } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { MIN_PASSWORD_LENGTH } from "@/lib/password";
import { MustChangeCheckbox, PasswordField } from "./PasswordField";
import { SignInDetails } from "./SignInDetails";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../components/ui/dialog";

interface Props {
  user: Schemas["AdminUser"];
  onClose: () => void;
}

/**
 * The admin's form for a user's new password, then the sign-in details, shown once.
 * @param props - The user, and `onClose`.
 * @returns The open dialog.
 */
export function ResetPasswordDialog({ user, onClose }: Props) {
  const reset = useResetUserPassword();
  const [password, setPassword] = useState("");
  const [mustChange, setMustChange] = useState(true);
  const [alert, setAlert] = useState<string | null>(null);
  const [error, setError] = useState<string | undefined>();
  const [done, setDone] = useState<{ password: string; mustChange: boolean } | null>(null);
  const who = user.display_name ? `${user.display_name} (${user.username})` : user.username;

  /**
   * Checks the length and sets the password, which signs the user out everywhere.
   * @param e - The form's submit event.
   */
  async function submit(e: FormEvent) {
    e.preventDefault();
    setAlert(null);
    setError(undefined);
    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`Use at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }
    try {
      await reset.mutateAsync({ id: user.id, body: { password, must_change_password: mustChange } });
      setDone({ password, mustChange });
      setPassword("");
    } catch (err) {
      if (err instanceof ApiError && err.code === "weak_password") {
        setError(fieldErrors(err).password ?? errorMessage(err));
      } else setAlert(errorMessage(err));
    }
  }

  return (
    <Dialog open onOpenChange={(next) => !next && !reset.isPending && onClose()}>
      <DialogContent>
        {done ? (
          <SignInDetails
            title="Sign-in details"
            message={`Password reset. ${user.username} was signed out everywhere.`}
            username={user.username}
            {...done}
            onDone={onClose}
          />
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Set a new password for {who}</DialogTitle>
              <DialogDescription>
                They will be signed out on every device. Their entries are not touched.
              </DialogDescription>
            </DialogHeader>
            <form className="flex flex-col gap-4" noValidate onSubmit={(e) => void submit(e)}>
              <PasswordField label="New password" value={password} onChange={setPassword} error={error} />
              <MustChangeCheckbox checked={mustChange} onChange={setMustChange} />
              {alert && (
                <Alert variant="destructive">
                  <CircleAlert aria-hidden="true" />
                  <AlertDescription>{alert}</AlertDescription>
                </Alert>
              )}
              <DialogFooter>
                <Button type="button" variant="outline" disabled={reset.isPending} onClick={onClose}>
                  Cancel
                </Button>
                <Button type="submit" disabled={reset.isPending}>
                  {reset.isPending ? "Saving…" : "Reset password"}
                </Button>
              </DialogFooter>
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
