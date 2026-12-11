import { PasswordCard } from "./PasswordCard";
import { ProfileCard } from "./ProfileCard";
import { SessionsCard } from "./SessionsCard";

/** Settings › Account (root §6.15). */
export function AccountSection() {
  return (
    <>
      <ProfileCard />
      <PasswordCard />
      <SessionsCard />
    </>
  );
}
