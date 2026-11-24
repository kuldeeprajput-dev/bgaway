"use client";

import { ArrowDownToLine, Moon, Sun } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { themeStorageKey } from "../lib/theme";

export function HeaderActions() {
  const pathname = usePathname();

  function toggleTheme() {
    const root = document.documentElement;
    const currentTheme = root.dataset.theme ?? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    const nextTheme = currentTheme === "dark" ? "light" : "dark";
    root.dataset.theme = nextTheme;
    try {
      localStorage.setItem(themeStorageKey, nextTheme);
    } catch {
      // Keep the current page theme when storage is unavailable.
    }
  }

  return (
    <div className="flex shrink-0 items-center gap-1.5 justify-self-end sm:gap-2">
      <button
        type="button"
        title="Switch color theme"
        className="grid size-11 cursor-pointer place-items-center rounded-lg border border-rule text-muted hover:bg-quiet hover:text-ink"
        onClick={toggleTheme}
      >
        <Moon size={17} aria-hidden="true" className="dark:hidden" />
        <Sun size={18} aria-hidden="true" className="hidden dark:block" />
        <span className="sr-only dark:hidden">Switch to dark mode</span>
        <span className="sr-only hidden dark:inline">Switch to light mode</span>
      </button>
      <Link href="/download" aria-current={pathname === "/download" ? "page" : undefined} className="button min-h-11 min-w-11 rounded-lg px-2.5 py-2 sm:px-3.5">
        <ArrowDownToLine size={16} aria-hidden="true" />
        <span className="sr-only sm:not-sr-only">Download</span>
      </Link>
    </div>
  );
}
