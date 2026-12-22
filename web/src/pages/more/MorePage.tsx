import { ChevronRight } from "lucide-react";
import { Link } from "react-router";
import { useMe } from "../../api";
import { isAdmin } from "../../shell/me";
import { MORE_GROUPS } from "../../shell/navigation";
import { Page } from "../Page";

/**
 * The phone More list (#335): what the tab bar has no room for.
 * Admin entries show only to admins.
 * @returns The page.
 */
export function MorePage() {
  const admin = isAdmin(useMe().data);
  return (
    <Page title="More">
      {MORE_GROUPS.map(({ title, items }) => {
        const shown = items.filter((item) => admin || !item.adminOnly);
        return (
          <section key={title} aria-label={title} className="flex flex-col gap-2">
            <h2 className="m-0 text-xs font-semibold tracking-[0.06em] text-muted-foreground uppercase">{title}</h2>
            <ul className="m-0 flex list-none flex-col divide-y divide-border rounded-xl border border-border bg-card p-0">
              {shown.map(({ path, label, subtitle, Icon }) => (
                <li key={path}>
                  <Link to={path} className="flex min-h-14 items-center gap-3 px-4 py-2 text-foreground no-underline">
                    <Icon aria-hidden="true" className="size-5 text-muted-foreground" />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="font-semibold">{label}</span>
                      <span className="text-sm text-muted-foreground">{subtitle}</span>
                    </span>
                    <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </Page>
  );
}
