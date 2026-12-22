import { createContext, useContext, useSyncExternalStore } from "react";
import type { Session, SessionState } from "./session";

export const SessionContext = createContext<Session | null>(null);

/**
 * The session store (sign in, sign out, the auth service).
 * Throws outside `SessionProvider`.
 * @returns The store. It doesn't change, so reading it never re-renders.
 */
export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error("useSession must be used inside <SessionProvider>");
  return session;
}

/**
 * The current auth state; re-renders when it changes.
 * @returns Signed in, or signed out with an optional notice.
 */
export function useSessionState(): SessionState {
  const session = useSession();
  return useSyncExternalStore(session.subscribe, session.getState);
}
