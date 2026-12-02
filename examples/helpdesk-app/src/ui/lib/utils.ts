// cn — merge conditional class names with Tailwind conflict resolution.
// Vendored shadcn-style helper; no runtime engine, safe in SSR and browser.
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
