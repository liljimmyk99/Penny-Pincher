import { Button } from "@/components/ui/button";
import { useSimilarMerchants } from "../../api";

/**
 * When the text is no stored merchant but is close to one: "Use <name>" searches for that name instead.
 * @param props - The search text, and what to do with the suggested name.
 * @returns The suggestion, or null when there is none.
 */
export function SimilarMerchant({ q, onUse }: { q: string; onUse: (name: string) => void }) {
  const near = useSimilarMerchants(q);
  const name = near.data?.kind === "similar" ? near.data.similar[0] : undefined;
  if (!name) return null;
  return (
    <p className="m-0 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
      Did you mean
      <Button type="button" size="sm" variant="outline" onClick={() => onUse(name)}>
        Use {name}
      </Button>
    </p>
  );
}
