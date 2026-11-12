"use client";

import { useEffect, useState, type ReactNode } from "react";

export function ScrollHeader({ children }: { children: ReactNode }) {
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    let previousY = window.scrollY;
    const root = document.documentElement;

    function handleScroll() {
      const y = Math.max(0, Math.min(window.scrollY, root.scrollHeight - root.clientHeight));
      if (y <= 8) {
        previousY = y;
        setHidden(false);
        return;
      }
      if (Math.abs(y - previousY) < 8) return;
      setHidden(y > previousY);
      previousY = y;
    }

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  return (
    <header className={`sticky top-0 z-20 bg-paper motion-safe:transition-transform motion-safe:duration-200 has-[:focus-visible]:translate-y-0 max-sm:shadow-[inset_0_-1px_var(--color-rule)] ${hidden ? "-translate-y-full" : "translate-y-0"}`}>
      {children}
    </header>
  );
}
