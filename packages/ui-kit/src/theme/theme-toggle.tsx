import type { ReactNode } from "react";
// Theme switch button used in the reference user menu.

import { Icon } from "../icons";
import type { ThemeMode } from "../tokens";
import { cn } from "../utils";
import { useTheme } from "./theme-provider";

const ORDER: readonly ThemeMode[] = ["system", "light", "dark"];

export function ThemeToggle({ className }: { className?: string }): ReactNode {
  const { theme, setTheme } = useTheme();
  const next = ORDER[(ORDER.indexOf(theme) + 1) % ORDER.length] ?? "light";
  return (
    <button
      type="button"
      className={cn(
        "flex w-full items-center gap-2 rounded-lg px-2 py-1 text-sm",
        className
      )}
      onClick={() => setTheme(next)}
      aria-label={`Theme: ${theme}. Switch to ${next}`}
    >
      <Icon name={theme === "dark" ? "moon" : "sun"} size={16} />
      <span className="capitalize">{theme}</span>
    </button>
  );
}
