import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

/**
 * Combines multiple class names intelligently using clsx for conditional logic
 * and tailwind-merge to handle conflicting Tailwind classes.
 *
 * This ensures that later classes override earlier ones when they conflict,
 * making it perfect for component props that need to accept className overrides.
 *
 * @example
 * cn("px-2 py-1", "px-4") // "py-1 px-4" (px-4 overrides px-2)
 * cn("text-red-500", isActive && "text-blue-500") // Conditionally applies classes
 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
