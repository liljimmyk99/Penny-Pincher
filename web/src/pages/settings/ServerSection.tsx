import { RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useHealth } from "../../api";
import { FormField } from "../../components/FormField";
import { SectionCard } from "../../components/SectionCard";
import { formatDateTime } from "../admin/format";

/** This web app's build, from `VITE_APP_VERSION` at build time (the web Dockerfile's VERSION). */
const APP_VERSION = import.meta.env.VITE_APP_VERSION || "dev";

/**
 * The address this page talks to: its own origin and sub-path (root §6.15: read-only on the web).
 * @returns The URL without a trailing slash.
 */
function serverUrl(): string {
  return window.location.origin + import.meta.env.BASE_URL.replace(/\/$/, "");
}

/**
 * Settings › Server (#255): the read-only server URL, Connected / Unreachable
 * from `GET /healthz`, Test connection, and the app and API versions.
 * @returns The card.
 */
export function ServerSection() {
  const health = useHealth();
  const reachable = health.isSuccess;
  const checking = health.isFetching;

  return (
    <SectionCard
      title="Server"
      description="The Penny Pincher server this browser talks to."
      action={
        health.isPending ? undefined : reachable ? (
          <Badge variant="income">Connected</Badge>
        ) : (
          <Badge variant="unconfirmed">Unreachable</Badge>
        )
      }
    >
      <div className="flex flex-col gap-4">
        <FormField label="Server URL" description="On the web, this is the address you opened. Change it in the Mac app.">
          {(control) => <Input {...control} readOnly value={serverUrl()} className="font-mono" />}
        </FormField>
        {health.isError && !checking && (
          <p role="alert" className="m-0 rounded-md border border-unconfirmed-pill bg-unconfirmed-tint px-3 py-2.5 text-sm text-unconfirmed-text">
            Can’t reach the server. Check that the server is running, then test the connection again.
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="outline" disabled={checking} onClick={() => void health.refetch()}>
            <RefreshCw aria-hidden="true" className={checking ? "animate-spin motion-reduce:animate-none" : undefined} />
            {checking ? "Testing…" : "Test connection"}
          </Button>
          <span role="status" className="text-[13px] text-muted-foreground">
            {checking
              ? "Checking…"
              : health.dataUpdatedAt || health.errorUpdatedAt
                ? `Checked ${formatDateTime(new Date(Math.max(health.dataUpdatedAt, health.errorUpdatedAt)).toISOString())}`
                : ""}
          </span>
        </div>
        <dl className="m-0 grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-sm">
          <dt className="text-muted-foreground">Web app</dt>
          <dd className="m-0 font-mono">{APP_VERSION}</dd>
          <dt className="text-muted-foreground">API</dt>
          <dd className="m-0 font-mono">{health.data?.version ?? "—"}</dd>
        </dl>
      </div>
    </SectionCard>
  );
}
