import { formatCount } from "../../../lib/format";

/** "1 entry", "1,234 entries". */
export const entriesLabel = (n: number) => `${formatCount(n)} ${n === 1 ? "entry" : "entries"}`;
