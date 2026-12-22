import {
  Download,
  Lock,
  LogOut,
  Settings,
  Shield,
} from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useMe } from "../api";
import { useSession } from "../auth";
import { toast } from "../lib/toast";
import { ChangePasswordDialog } from "./ChangePasswordDialog";
import { displayName, isAdmin } from "./me";
import { ADMIN_PATH, EXPORT_PATH, SETTINGS_PATH } from "./navigation";
import { isApplePlatform } from "./platform";

/** Links inside the menu keep the menu's text colour, not the link colour. */
const linkItem = "text-inherit no-underline";

/**
 * The quiet text at the right of a menu item, such as its shortcut. Hidden from assistive tech.
 * @param props - The text.
 * @returns The hint.
 */
function Hint({ children }: { children: string }) {
  return (
    <span className="ml-auto text-xs font-semibold text-muted-foreground" aria-hidden="true">
      {children}
    </span>
  );
}

/**
 * A round initial for the signed-in user. Decorative: the name is always shown next to it.
 * @param props - The name the initial comes from (its first letter or digit, "?" without one) and
 *   the size.
 * @returns The avatar.
 */
function UserAvatar({ name, size = "default" }: { name: string; size?: "default" | "lg" }) {
  const initial = name.match(/[\p{L}\p{N}]/u)?.[0]?.toUpperCase() ?? "?";
  return (
    <Avatar size={size} aria-hidden="true">
      <AvatarFallback className="bg-primary font-semibold text-primary-foreground group-data-[size=lg]/avatar:text-[15px]">
        {initial}
      </AvatarFallback>
    </Avatar>
  );
}

/**
 * The account button (an avatar in the desktop corner and the phone top bar) and its menu (#172, V2
 * "Account menu"): who is signed in (name and username), Settings,
 * Export data, Admin dashboard (admins only), Change
 * password, Sign out. Radix supplies the menu behaviour (focus, arrow keys,
 * Esc, outside click).
 * @returns The button with its menu, and the Change password dialog while it is open.
 */
export function AccountMenu() {
  const me = useMe().data;
  const session = useSession();
  const name = displayName(me);
  const admin = isAdmin(me);
  const apple = isApplePlatform();
  const [changing, setChanging] = useState(false);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          {/* Just the avatar; the name and role stay in the accessible name. */}
          <button
            type="button"
            className="flex size-11 cursor-pointer items-center justify-center rounded-full border border-border bg-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <UserAvatar name={name} />
            <span className="sr-only">
              {name}, {admin ? "Admin" : "Member"}
            </span>
          </button>
        </DropdownMenuTrigger>

            <DropdownMenuContent
              // Radix labels the menu by its trigger (name + role); "Account" reads better.
              aria-label="Account"
              aria-labelledby={undefined}
              side="bottom"
              align="end"
              sideOffset={8}
              collisionPadding={12}
              className="w-[300px] p-2"
            >
              <div className="flex items-center gap-3 px-3 pt-2.5 pb-3">
                <UserAvatar name={name} size="lg" />
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="truncate text-[15px] font-semibold">{name}</span>
                  {/* The username, unless the name above already is it. */}
                  {me?.username && me.username !== name && (
                    <span className="truncate text-[13px] text-muted-foreground">{me.username}</span>
                  )}
                </span>
              </div>

              <DropdownMenuSeparator />
              <DropdownMenuItem asChild className={linkItem}>
                <Link to={SETTINGS_PATH} aria-keyshortcuts={apple ? "Meta+," : "Control+,"}>
                  <Settings aria-hidden="true" />
                  Settings
                  <Hint>{apple ? "⌘ ," : "Ctrl+,"}</Hint>
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild className={linkItem}>
                <Link to={EXPORT_PATH}>
                  <Download aria-hidden="true" />
                  Export data
                  <Hint>CSV or Excel</Hint>
                </Link>
              </DropdownMenuItem>
              {admin && (
                <DropdownMenuItem asChild className={linkItem}>
                  <Link to={ADMIN_PATH}>
                    <Shield aria-hidden="true" />
                    Admin dashboard
                    {/* The orange tag of the V2 board, on the unconfirmed pill tokens. */}
                    <Badge variant="unconfirmed" className="ml-auto" aria-hidden="true">
                      Admin
                    </Badge>
                  </Link>
                </DropdownMenuItem>
              )}

              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => setChanging(true)}>
                <Lock aria-hidden="true" />
                Change password
              </DropdownMenuItem>
              <DropdownMenuItem
                className="text-danger-alert-foreground focus:text-danger-alert-foreground"
                onSelect={() => {
                  // The session turns signed out and AuthGate shows the sign-in screen.
                  session.signOut().catch(() => {});
                }}
              >
                <LogOut aria-hidden="true" className="text-current" />
                Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
      </DropdownMenu>
      {changing && (
        <ChangePasswordDialog
          onClose={() => setChanging(false)}
          onChanged={() => {
            setChanging(false);
            toast("Password changed");
          }}
        />
      )}
    </>
  );
}
