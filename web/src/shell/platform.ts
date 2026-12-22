/**
 * Apple platforms use ⌘ where others use Ctrl.
 * @returns True on a Mac, iPhone or iPad, going by the user agent.
 */
export const isApplePlatform = () => /Mac|iPhone|iPad/.test(navigator.userAgent);
