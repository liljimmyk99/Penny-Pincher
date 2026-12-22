import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/**
 * Joins class names and lets later Tailwind classes override earlier ones.
 * @param inputs - Class names, arrays or condition maps, as `clsx` takes them.
 * @returns One class string.
 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
