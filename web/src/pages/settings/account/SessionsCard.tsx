import { LogOut } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { errorMessage, useRevokeSessions, useSessions, type Schemas } from "../../../api";
import { DeleteDialog } from "../../../components/DeleteDialog";
import { LoadError } from "../../../components/LoadError";
import { LoadingSection } from "../../../components/LoadingSection";
import { SectionCard } from "../../../components/SectionCard";
import { StatusLine } from "../../../components/StatusLine";
import { edgeColumns } from "../../../components/tableStyles";
import { toast } from "../../../lib/toast";
import { formatDateTime } from "../../admin/format";

type Session = Schemas["Session"];

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The name a session's row goes by: "This device", else "Session N" in list order. */
function labels(sessions: Session[]): Map<string, string> {
  let n = 1;
  return new Map(sessions.map((s) => [s.id, s.current ? "This device" : `Session ${++n}`]));
}

/**
 * Settings › Account › Active sessions (#255): what the `sessions` table stores,
 * nothing more (root §10). Sign out one other session, or all of them.
 */
export function SessionsCard() {
  const sessions = useSessions();
  const { one, others } = useRevokeSessions();
  const [confirmOthers, setConfirmOthers] = useState(false);
  const list = sessions.data ?? [];
  const otherCount = list.filter((s) => !s.current).length;
  const names = labels(list);

  function revoke(session: Session) {
    one.mutate(session.id, {
      onSuccess: () => toast(`${names.get(session.id)} signed out`),
      onError: (err) => toast.error(errorMessage(err)),
    });
  }

  return (
    <SectionCard
      flush
      title="Active sessions"
      description="Every sign-in to your account. Sessions end on their own 30 days after sign-in; signing one out ends it right away."
      action={
        otherCount > 0 ? (
          <Button variant="outline" onClick={() => setConfirmOthers(true)}>
            Sign out all other sessions
          </Button>
        ) : undefined
      }
    >
      {sessions.isPending ? (
        <LoadingSection label="sessions" rows={2} className="px-5" />
      ) : sessions.isError ? (
        <div className="px-5">
          <LoadError
            message={`Couldn’t load sessions. You’re still signed in. ${errorMessage(sessions.error)}`}
            onRetry={() => void sessions.refetch()}
          />
        </div>
      ) : (
        <>
          <Table aria-label="Active sessions" className={cn("min-w-[620px]", edgeColumns)}>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead scope="col">Session</TableHead>
                <TableHead scope="col">Signed in</TableHead>
                <TableHead scope="col">Last active</TableHead>
                <TableHead scope="col">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.map((s) => (
                <TableRow key={s.id} data-current={s.current || undefined}>
                  <TableHead scope="row" className="font-semibold text-foreground">
                    {s.current ? <Badge variant="selected">This device</Badge> : names.get(s.id)}
                  </TableHead>
                  <TableCell>
                    <span className="flex flex-col">
                      <span className="tabular-nums">{formatDateTime(s.created_at)}</span>{" "}
                      <span className="text-xs text-muted-foreground">Ends {formatDateTime(s.ends_at)}</span>
                    </span>
                  </TableCell>
                  <TableCell className="tabular-nums">{s.current ? "Active now" : formatDateTime(s.last_used_at)}</TableCell>
                  <TableCell className="text-right">
                    {!s.current && (
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Sign out ${names.get(s.id)}`}
                        disabled={one.isPending && one.variables === s.id}
                        onClick={() => revoke(s)}
                      >
                        Sign out
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {otherCount === 0 && (
            <StatusLine inset live={false}>
              No other sessions. Only this device is signed in.
            </StatusLine>
          )}
        </>
      )}
      <DeleteDialog
        open={confirmOthers}
        icon={LogOut}
        title="Sign out all other sessions?"
        body={`${plural(otherCount, "other session", "other sessions")} will be signed out right away. This browser stays signed in.`}
        confirmLabel="Sign out others"
        pending={others.isPending}
        error={others.isError ? errorMessage(others.error) : null}
        onConfirm={() =>
          others.mutate(undefined, {
            onSuccess: ({ revoked }) => {
              setConfirmOthers(false);
              toast(`${plural(revoked, "session", "sessions")} signed out`);
            },
          })
        }
        onCancel={() => {
          setConfirmOthers(false);
          others.reset();
        }}
      />
    </SectionCard>
  );
}
