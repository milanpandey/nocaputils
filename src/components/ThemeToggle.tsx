"use client";

import { useEffect, useSyncExternalStore } from "react";
import ToolIcon from "@/components/ui/ToolIcon";

const listeners = new Set<() => void>();

function readDarkMode(): boolean {
  if (typeof window === "undefined") return false;
  const saved = window.localStorage.getItem("theme");
  if (saved === "dark") return true;
  if (saved === "light") return false;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === "theme" || e.key === null) listener();
  };
  if (typeof window !== "undefined") {
    window.addEventListener("storage", onStorage);
  }
  return () => {
    listeners.delete(listener);
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", onStorage);
    }
  };
}

function setDarkModeShared(next: boolean) {
  if (typeof window === "undefined") return;
  document.documentElement.classList.toggle("dark", next);
  window.localStorage.setItem("theme", next ? "dark" : "light");
  for (const listener of listeners) listener();
}

export default function ThemeToggle() {
  const darkMode = useSyncExternalStore(subscribe, readDarkMode, () => false);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", darkMode);
  }, [darkMode]);

  return (
    <button
      type="button"
      onClick={() => setDarkModeShared(!darkMode)}
      className="neo-button neo-button-theme flex h-10 w-10 items-center justify-center"
      aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"}
      title={darkMode ? "Light mode" : "Dark mode"}
      aria-pressed={darkMode}
    >
      <ToolIcon name={darkMode ? "Sun" : "Moon"} size={17} />
    </button>
  );
}
