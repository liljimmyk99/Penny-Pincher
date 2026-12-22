import { PasswordCard } from "./PasswordCard";
import { ProfileCard } from "./ProfileCard";
import { SessionsCard } from "./SessionsCard";

/**
 * Settings › Account (root §6.15).
 * @returns The profile, password and sessions cards.
 */
export function AccountSection() {
  return (
    <>
      <ProfileCard />
      <PasswordCard />
      <SessionsCard />
      <p className="m-0 text-xs leading-[1.5] text-muted-foreground">
        Mac app settings (launch at login, menu bar shortcut) appear only in the Mac app.
      </p>
    </>
  );
}
