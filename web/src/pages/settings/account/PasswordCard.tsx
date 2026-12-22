import { LogOut } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useSession } from "../../../auth";
import { SectionCard } from "../../../components/SectionCard";
import { MIN_PASSWORD_LENGTH } from "../../../lib/password";
import { toast } from "../../../lib/toast";
import { ChangePasswordDialog } from "../../../shell/ChangePasswordDialog";

/**
 * Settings › Account › Password & sign-in: change password and sign out of this browser.
 * @returns The card and, while open, the Change password dialog.
 */
export function PasswordCard() {
  const session = useSession();
  const [changing, setChanging] = useState(false);
  return (
    <SectionCard title="Password & sign-in">
      <div className="flex flex-col divide-y divide-border">
        <Row title="Password" hint={`Use at least ${MIN_PASSWORD_LENGTH} characters. Changing it signs you out on your other devices.`}>
          <Button variant="outline" onClick={() => setChanging(true)}>
            Change password
          </Button>
        </Row>
        <Row title="Sign out" hint="Sign out of Penny Pincher in this browser.">
          <Button variant="outline" onClick={() => session.signOut().catch(() => {})}>
            <LogOut aria-hidden="true" />
            Sign out
          </Button>
        </Row>
      </div>
      {changing && (
        <ChangePasswordDialog
          onClose={() => setChanging(false)}
          onChanged={() => {
            setChanging(false);
            toast("Password changed");
          }}
        />
      )}
    </SectionCard>
  );
}

/**
 * A title and hint with an action beside them.
 * @param props - The two texts and the action.
 * @returns The row.
 */
function Row({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="text-sm font-semibold">{title}</span>
        <span className="text-[13px] text-muted-foreground">{hint}</span>
      </div>
      {children}
    </div>
  );
}
