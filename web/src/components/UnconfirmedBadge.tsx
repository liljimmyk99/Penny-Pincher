import { Badge } from "@/components/ui/badge";

/**
 * "Unconfirmed" (#176, #320): a template copy the user hasn't checked yet. The
 * brand-orange dot is decorative; the text says the same.
 * @returns The badge.
 */
export function UnconfirmedBadge() {
  return (
    <Badge variant="unconfirmed">
      <span aria-hidden="true" className="size-1.5 rounded-full bg-brand" />
      Unconfirmed
    </Badge>
  );
}
