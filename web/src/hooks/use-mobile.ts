import * as React from "react"

/*
 * App-wide rule (#172): below Tailwind's `md` breakpoint (768px) the
 * dock gives way to the phone tab bar and screens switch to their phone layout. Read from
 * matchMedia so the first render is already right and tests can stub it.
 */
const MOBILE_BREAKPOINT = 768
const QUERY = `(max-width: ${MOBILE_BREAKPOINT - 1}px)`

/**
 * Listens for the window crossing the phone breakpoint.
 * @param onChange - Called on each crossing, in either direction.
 * @returns A function that stops listening.
 */
function subscribe(onChange: () => void) {
  const mql = window.matchMedia(QUERY)
  mql.addEventListener("change", onChange)
  return () => mql.removeEventListener("change", onChange)
}

/**
 * Whether the window is narrower than 768px. Re-renders when that changes.
 * @returns True at phone width; false where there is no window.
 */
export function useIsMobile() {
  return React.useSyncExternalStore(
    subscribe,
    () => window.matchMedia(QUERY).matches,
    () => false
  )
}
