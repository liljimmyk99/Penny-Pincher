import { ChevronLeft, ChevronRight } from "lucide-react";
import { Fragment } from "react";
import { Link, NavLink, Navigate, useParams } from "react-router";
import { cn } from "@/lib/utils";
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
 */
export function SettingsPage() {
  const { section: sectionId } = useParams();
  const mobile = useIsMobile();
  const section = findSection(sectionId);

  if (sectionId !== undefined && !section) return <NotFoundPage />;
  if (!section) {
    if (!mobile) return <Navigate to={settingsPath("account")} replace />;
    return (
      <Page title="Settings">
        <p className="m-0 -mt-3 text-sm text-muted-foreground">{DESCRIPTION}</p>
        <PhoneList />
      </Page>
    );
  }

  if (mobile) {
    return (
      <Page title={section.label} eyebrow="Settings">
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
      <div className="grid items-start gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
        <DesktopNav current={section.id} />
        <SectionPanel section={section} />
      </div>
    </Page>
  );
}

function SectionPanel({ section }: { section: SettingsSection }) {
  return (
    <section aria-label={section.label} className="flex min-w-0 flex-col gap-6" data-section={section.id}>
      <SectionContent id={section.id} />
    </section>
  );
}

/** The secondary nav (desktop): one link per section, the current one marked. */
function DesktopNav({ current }: { current: string }) {
  return (
    <nav aria-label="Settings sections" className="flex flex-col gap-3 lg:sticky lg:top-6">
      <ul className="m-0 flex list-none flex-wrap gap-1 p-0 lg:flex-col">
        {SETTINGS_SECTIONS.map(({ id, label, Icon }) => (
          <li key={id}>
            <NavLink
              to={settingsPath(id)}
              aria-current={id === current ? "page" : undefined}
              className={cn(
                "flex min-h-11 items-center gap-2.5 rounded-md px-3 text-sm font-medium text-muted-foreground no-underline hover:bg-accent hover:text-accent-foreground",
                id === current && "bg-accent font-semibold text-accent-foreground",
              )}
            >
              <Icon aria-hidden="true" className="size-[18px]" />
              {label}
            </NavLink>
          </li>
        ))}
      </ul>
      <p className="m-0 hidden px-3 text-xs leading-[1.5] text-muted-foreground lg:block">
        Mac app settings (launch at login, menu bar shortcut) appear only in the Mac app.
      </p>
    </nav>
  );
}

/** The phone's section list, grouped as on the mobile board. */
function PhoneList() {
  return (
    <nav aria-label="Settings sections" className="flex flex-col gap-5">
      {PHONE_GROUPS.map((group) => {
        const headingId = `settings-group-${group.replaceAll(/\W+/g, "-").toLowerCase()}`;
        return (
          <Fragment key={group}>
            <div className="flex flex-col gap-2">
              <h2 id={headingId} className="m-0 px-1 text-xs font-semibold tracking-[0.06em] text-muted-foreground uppercase">
                {group}
              </h2>
              <ul aria-labelledby={headingId} className="m-0 flex list-none flex-col overflow-hidden rounded-xl border border-border bg-card p-0">
                {SETTINGS_SECTIONS.filter((s) => s.group === group).map(({ id, label, hint, Icon }) => (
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
