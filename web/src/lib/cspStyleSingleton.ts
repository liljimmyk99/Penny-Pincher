/**
 * Stands in for `react-style-singleton` (aliased in vite.config.ts), which Radix
 * dialogs and menus use, through `react-remove-scroll`, to lock page scrolling
 * while they are open.
 *
 * The package injects its CSS as a <style> element. The Content-Security-Policy
 * (deploy/Caddyfile) blocks inline styles: `style-src` has no 'unsafe-inline',
 * and a hash can't work because the CSS contains the scrollbar's width. This
 * version adds the same CSS as a constructed stylesheet (`adoptedStyleSheets`),
 * which the CSP doesn't restrict. Same exports and behaviour as the package
 * (v2.2): the CSS is added when the first instance mounts and removed when the
 * last one unmounts. Where constructed stylesheets aren't supported, nothing is
 * added, so the page simply doesn't lock while a dialog is open.
 */
import { useEffect } from "react";

/**
 * Whether this browser supports constructed stylesheets.
 * @returns False where they are missing; the page then doesn't lock scrolling.
 */
function canAdopt(): boolean {
  return (
    typeof document !== "undefined" &&
    "adoptedStyleSheets" in document &&
    typeof CSSStyleSheet === "function" &&
    "replaceSync" in CSSStyleSheet.prototype
  );
}

/**
 * One reference-counted stylesheet, as the package's function of the same name.
 * @returns `add` and `remove`, to be called in pairs.
 */
export function stylesheetSingleton() {
  let counter = 0;
  let sheet: CSSStyleSheet | null = null;
  return {
    /**
     * Counts a user. The first one adopts the CSS; later ones share that sheet and their `style` is
     * ignored.
     * @param style - The CSS text.
     */
    add(style: string) {
      if (counter === 0 && canAdopt()) {
        sheet = new CSSStyleSheet();
        sheet.replaceSync(style);
        document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
      }
      counter++;
    },
    /** Drops a user. The last one takes the sheet out of the document. */
    remove() {
      counter--;
      if (counter === 0 && sheet) {
        const added = sheet;
        document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== added);
        sheet = null;
      }
    },
  };
}

/**
 * Makes a hook whose instances share one stylesheet.
 * @returns A hook that adds `styles` while its component is mounted. With `isDynamic` it is
 *   re-added when `styles` goes from empty to set or back.
 */
export function styleHookSingleton() {
  const sheet = stylesheetSingleton();
  return function useStyle(styles: string, isDynamic?: boolean) {
    useEffect(
      () => {
        sheet.add(styles);
        return () => sheet.remove();
      },
      // As in the package: added once on mount; changed only when marked dynamic.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [styles && isDynamic],
    );
  };
}

/**
 * Makes a component whose instances share one stylesheet.
 * @returns A component that renders nothing and applies its `styles` prop while mounted.
 */
export function styleSingleton() {
  const useStyle = styleHookSingleton();
  return function Sheet({ styles, dynamic }: { styles: string; dynamic?: boolean }) {
    useStyle(styles, dynamic);
    return null;
  };
}
