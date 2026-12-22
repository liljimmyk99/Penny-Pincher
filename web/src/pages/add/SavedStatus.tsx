import { Check } from "lucide-react";
/**
 * The "Saved …" line: always in the page as a polite status, empty until something
 * saves. It is never display:none while empty, so screen readers keep the live
 * region and announce the text when it arrives.
 * @param props - The line to show, or null for none.
 * @returns The live region.
 */
export function SavedStatus({ text }: { text: string | null }) {
  return (
    <div
      role="status"
      className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-status-alert-foreground"
    >
      {text && (
        <>
          <Check className="size-4" aria-hidden="true" />
          {text}
        </>
      )}
    </div>
  );
}
