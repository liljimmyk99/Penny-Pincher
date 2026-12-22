import { useLocation } from "react-router";
import { MORE_PATHS } from "./navigation";

/**
 * True on More and on every page reached from it (#335).
 * @returns Whether the More tab is the current one.
 */
export function useInMore() {
  const { pathname } = useLocation();
  return MORE_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}
