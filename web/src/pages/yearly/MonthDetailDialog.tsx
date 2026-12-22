import { Link } from "react-router";
import { errorMessage, useMonthlySummary } from "../../api";
import { ChangeBadge } from "@/components/ChangeBadge";
import { LoadError } from "@/components/LoadError";
import { LoadingSection } from "@/components/LoadingSection";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatMonth, monthName } from "../../lib/dates";
import { formatCents } from "../../lib/money";
import { percentOfIncome } from "../summary/summary";

/**
 * One month, read-only (web/AGENTS.md "Yearly"): spending by category with percent of
 * combined net income and the change vs. last month, then income by source. Editing
 * happens in the month's own Summary ("Open full month").
 * @param props - The month, `YYYY-MM`, and `onClose`.
 * @returns The open dialog.
 */
export function MonthDetailDialog({ month, onClose }: { month: string; onClose: () => void }) {
  const summary = useMonthlySummary(month);
  const data = summary.data;
  const net = data?.income.combined.net_cents ?? 0;
  const categories = data?.spending.categories.filter((c) => c.total_cents !== 0 || c.previous_month_total_cents !== 0) ?? [];
  const sources = data?.income.sources.filter((s) => s.entry_count > 0) ?? [];

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-h-[90vh] w-[min(720px,calc(100vw-32px))] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-3">
            {formatMonth(month)}
            <Badge variant="secondary">Read-only</Badge>
          </DialogTitle>
          <DialogDescription>{monthName(month)} at a glance. Saving is counted in Spent.</DialogDescription>
        </DialogHeader>

        {summary.isPending && <LoadingSection label={monthName(month)} />}
        {summary.isError && (
          <LoadError message={`Couldn’t load ${monthName(month)}. ${errorMessage(summary.error)}`} onRetry={() => void summary.refetch()} />
        )}
        {data &&
          (data.is_empty ? (
            <p className="m-0 text-muted-foreground">Nothing logged for {monthName(month)}.</p>
          ) : (
            <>
              <Table aria-label={`Spending in ${monthName(month)}`} className="min-w-[420px]">
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead scope="col">Category</TableHead>
                    <TableHead scope="col" numeric>Spent</TableHead>
                    <TableHead scope="col" numeric>% of income</TableHead>
                    <TableHead scope="col" numeric>vs. last month</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {categories.map((c) => (
                    <TableRow key={c.category_id} className="hover:bg-transparent">
                      <TableHead scope="row" className="text-foreground">
                        {c.name} {c.is_saving && <Badge variant="saving">Saving</Badge>}
                      </TableHead>
                      <TableCell numeric>{formatCents(c.total_cents)}</TableCell>
                      <TableCell numeric>{percentOfIncome(c.total_cents, net)}</TableCell>
                      <TableCell numeric>
                        <ChangeBadge current={c.total_cents} previous={c.previous_month_total_cents} saving={c.is_saving} suffix="" />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
                <TableFooter className="font-bold">
                  <TableRow className="hover:bg-transparent">
                    <TableHead scope="row" className="text-foreground">Total spent</TableHead>
                    <TableCell numeric>{formatCents(data.spending.total_cents)}</TableCell>
                    <TableCell numeric>{percentOfIncome(data.spending.total_cents, net)}</TableCell>
                    <TableCell numeric>
                      <ChangeBadge current={data.spending.total_cents} previous={data.spending.previous_month_total_cents} suffix="" />
                    </TableCell>
                  </TableRow>
                </TableFooter>
              </Table>

              <Table aria-label={`Income in ${monthName(month)}`}>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead scope="col">Income source</TableHead>
                    <TableHead scope="col" numeric>Net</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sources.map((s) => (
                    <TableRow key={s.income_source_id} className="hover:bg-transparent">
                      <TableHead scope="row" className="text-foreground">{s.name}</TableHead>
                      <TableCell numeric className="text-income">{formatCents(s.net_cents)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
                <TableFooter className="font-bold">
                  <TableRow className="hover:bg-transparent">
                    <TableHead scope="row" className="text-foreground">Net income</TableHead>
                    <TableCell numeric className="text-income">{formatCents(net)}</TableCell>
                  </TableRow>
                </TableFooter>
              </Table>
            </>
          ))}

        <DialogFooter>
          <Button asChild>
            <Link to={`/summary?month=${month}`}>Open full month</Link>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
