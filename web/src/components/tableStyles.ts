/** Pads a flush table's first and last columns to the SectionCard's 20px edge. */
export const edgeColumns = "[&_tr>*:first-child]:pl-5 [&_tr>*:last-child]:pr-5";

/**
 * Below 768px a table's rows stack as cards (#320): the headings hide and a cell
 * that isn't self-evident names itself with `data-label`. Each table sets its
 * own `max-md:[&_tr]:grid-cols-*` and spans.
 */
export const stackedTable = [
  "max-md:block max-md:min-w-0 max-md:[&_thead]:hidden max-md:[&_tbody]:block max-md:[&_tfoot]:block",
  "max-md:[&_tr]:grid max-md:[&_tr]:items-end max-md:[&_tr]:gap-x-3 max-md:[&_tr]:px-3 max-md:[&_tr]:py-2",
  "max-md:[&_tr>*]:block max-md:[&_tr>*]:h-auto max-md:[&_tr>*]:w-auto max-md:[&_tr>*]:min-w-0 max-md:[&_tr>*]:px-1 max-md:[&_tr>*]:py-1 max-md:[&_tr>*]:text-left max-md:[&_tr>*]:whitespace-normal max-md:[&_tr>*:empty]:hidden",
  "max-md:[&_[data-label]]:before:block max-md:[&_[data-label]]:before:text-xs max-md:[&_[data-label]]:before:font-medium max-md:[&_[data-label]]:before:text-muted-foreground max-md:[&_[data-label]]:before:content-[attr(data-label)]",
].join(" ");

/** Quiet `cell` controls get a visible edge and a 44px target once they sit in a card. */
export const stackedFields =
  "max-md:[&_input]:h-11 max-md:[&_input]:border-input max-md:[&_[data-slot=select-trigger]]:h-11 max-md:[&_[data-slot=select-trigger]]:border-input";
