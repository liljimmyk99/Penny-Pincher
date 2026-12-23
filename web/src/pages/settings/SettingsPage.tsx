import { ChevronLeft, ChevronRight } from "lucide-react";
import { Fragment } from "react";
import { Link, NavLink, Navigate, useParams } from "react-router";
import { cn } from "@/lib/utils";
import { useMe, useSessions } from "../../api";
import { isAdmin } from "../../shell/me";
import { useIsMobile } from "@/hooks/use-mobile";
import { NotFoundPage } from "../NotFoundPage";
import { Page } from "../Page";
import { SectionContent } from "./SectionContent";
import { findSection, PHONE_GROUPS, SETTINGS_SECTIONS, settingsPath, type SettingsSection } from "./sections";

const DESCRIPTION = "Your account, how numbers and dates look, and the lists behind your entries.";

/**
 * Settings (root AGENTS.md §6.15, #254). Desktop: a secondary nav beside one
 * section at a time (`/settings/<section>`). Phone: `/settings` is the list of
 * sections and each opens on its own page with a way back.
 * @returns The page. An unknown section, or an admin one for a member, is "Page not found".
 */
export function SettingsPage() {
  const { section: sectionId } = useParams();
  const mobile = useIsMobile();
  const admin = isAdmin(useMe().data);
  const found = findSection(sectionId);
  const section = found?.adminOnly && !admin ? undefined : found;

  if (sectionId !== undefined && !section) return <NotFoundPage />;
  if (!section) {
    if (!mobile) return <Navigate to={settingsPath("account")} replace />;
    return (
      <Page title="Settings">
        <p className="m-0 -mt-3 text-sm text-muted-foreground">{DESCRIPTION}</p>
        <PhoneList admin={admin} />
      </Page>
    );
  }

  if (mobile) {
    return (
      <Page title={section.label}>
        <Link
          to="/settings"
          className="-mt-3 inline-flex min-h-11 w-fit items-center gap-1 text-sm font-semibold text-link no-underline hover:text-link-hover"
        >
          <ChevronLeft aria-hidden="true" className="size-4" />
          All settings
        </Link>
        <SectionPanel section={section} />
      </Page>
    );
  }

  return (
    <Page title="Settings">
      <p className="m-0 -mt-3 text-sm text-muted-foreground">{DESCRIPTION}</p>
      <div className="flex flex-col gap-6">
        <DesktopNav current={section.id} admin={admin} />
        <SectionPanel section={section} />
      </div>
    </Page>
  );
}

/**
 * One section's content. Its cards are the labelled regions, so the wrapper isn't one:
 * a second region of the same name would only repeat it.
 * @param props - The section.
 * @returns The wrapper.
 */
function SectionPanel({ section }: { section: SettingsSection }) {
  return (
    <section className="flex min-w-0 flex-col gap-6" data-section={section.id}>
      <SectionContent id={section.id} />
    </section>
  );
}

/**
 * The tab bar (desktop): one tab per section, the current one marked, and the read-only server on the right.
 * @param props - The current section's id, and whether to show the admin tabs.
 * @returns The navigation.
 */
function DesktopNav({ current, admin }: { current: string; admin: boolean }) {
  const host = window.location.host;
  return (
    <nav aria-label="Settings sections" className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-border">
      <ul className="m-0 flex list-none flex-wrap gap-1 p-0">
        {SETTINGS_SECTIONS.filter((s) => s.id !== "server" && (admin || !s.adminOnly)).map(({ id, label }) => (
          <li key={id}>
            <NavLink
              to={settingsPath(id)}
              aria-current={id === current ? "page" : undefined}
              className={cn(
                "-mb-px flex min-h-11 items-center border-b-2 border-transparent px-3 text-sm font-medium text-muted-foreground no-underline hover:text-foreground",
                id === current && "border-primary font-semibold text-foreground",
              )}
            >
              {label}
            </NavLink>
          </li>
        ))}
      </ul>
      <NavLink
        to={settingsPath("server")}
        aria-current={current === "server" ? "page" : undefined}
        className={cn(
          "flex min-h-11 items-center px-3 text-[13px] text-muted-foreground no-underline hover:text-foreground",
          current === "server" && "font-semibold text-foreground",
        )}
      >
        Server · {host} (read-only)
      </NavLink>
    </nav>
  );
}

/**
 * The phone's first row: who is signed in and how many sessions they have.
 * @returns The link to Account, or null until the user has loaded.
 */
function ProfileRow() {
  const me = useMe().data;
  const count = useSessions().data?.length;
  if (!me) return null;
  const name = me.display_name || me.username;
  return (
    <Link
      to={settingsPath("account")}
      className="flex min-h-14 items-center gap-3 rounded-xl border border-border bg-card px-4 py-2.5 text-foreground no-underline hover:bg-accent"
    >
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-[15px] font-semibold">{name}</span>
        <span className="text-[13px] text-muted-foreground">
          {count === undefined ? "Signed in" : `${count} ${count === 1 ? "session" : "sessions"}`}
        </span>
      </span>
      <ChevronRight aria-hidden="true" className="size-4 flex-none text-muted-foreground" />
    </Link>
  );
}

/**
 * The phone's section list, grouped as on the mobile board.
 * @param props - Whether to show the admin group.
 * @returns The navigation.
 */
function PhoneList({ admin }: { admin: boolean }) {
  return (
    <nav aria-label="Settings sections" className="flex flex-col gap-5">
      <ProfileRow />
      {PHONE_GROUPS.filter((g) => admin || g !== "Admin").map((group) => {
        const headingId = `settings-group-${group.replaceAll(/\W+/g, "-").toLowerCase()}`;
        return (
          <Fragment key={group}>
            <div className="flex flex-col gap-2">
              <h2 id={headingId} className="m-0 px-1 text-xs font-semibold tracking-[0.06em] text-muted-foreground uppercase">
                {group}
              </h2>
              <ul aria-labelledby={headingId} className="m-0 flex list-none flex-col overflow-hidden rounded-xl border border-border bg-card p-0">
                {SETTINGS_SECTIONS.filter((s) => s.group === group && (admin || !s.adminOnly)).map(({ id, label, hint, Icon }) => (
                  <li key={id} className="border-b border-border last:border-b-0">
                    <Link
                      to={settingsPath(id)}
                      className="flex min-h-14 items-center gap-3 px-4 py-2.5 text-foreground no-underline hover:bg-accent"
                    >
                      <Icon aria-hidden="true" className="size-[18px] flex-none text-muted-foreground" />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="text-[15px] font-semibold">{label}</span>{" "}
                        <span className="truncate text-[13px] text-muted-foreground">{hint}</span>
                      </span>
                      <ChevronRight aria-hidden="true" className="size-4 flex-none text-muted-foreground" />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </Fragment>
        );
      })}
    </nav>
  );
}
