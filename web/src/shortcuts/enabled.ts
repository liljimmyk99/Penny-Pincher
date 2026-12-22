import { useSyncExternalStore } from "react";

const KEY = "pp.shortcuts";
const CHANGED = "pp:shortcuts";

/**
 * Whether single-key shortcuts are on. Kept in this browser only; on unless turned off.
 * @returns True when on.
 */
export function shortcutsEnabled(): boolean {
  return window.localStorage.getItem(KEY) !== "off";
}

/**
 * Turns single-key shortcuts on or off in this browser.
 * @param on - The new state.
 */
export function setShortcutsEnabled(on: boolean) {
  window.localStorage.setItem(KEY, on ? "on" : "off");
  window.dispatchEvent(new Event(CHANGED));
}

/**
 * Calls back when the setting changes here or in another tab.
 * @param onChange - The callback.
 * @returns Removes the listeners.
 */
function subscribe(onChange: () => void) {
  window.addEventListener(CHANGED, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/**
 * The setting, re-rendering when it changes.
 * @returns True when single-key shortcuts are on.
 */
export const useShortcutsEnabled = () => useSyncExternalStore(subscribe, shortcutsEnabled);
