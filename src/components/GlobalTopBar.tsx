"use client";

import { useEffect, useId, useState } from "react";
import Link from "next/link";
import ThemeToggle from "@/components/ThemeToggle";
import CommandPalette from "@/components/CommandPalette";
import ToolIcon from "@/components/ui/ToolIcon";
import { CATEGORIES, getToolsForCategoryHub } from "@/lib/toolRegistry";
import { useLocalToolkitState } from "@/hooks/useLocalToolkitState";

export default function GlobalTopBar() {
  const [cmdkOpen, setCmdkOpen] = useState(false);
  const categoriesPopoverId = useId();
  const localPopoverId = useId();
  const { favorites } = useLocalToolkitState();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdkOpen((prev) => !prev);
        return;
      }
      if (e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName?.toLowerCase();
        const isEditable =
          tag === "input" ||
          tag === "textarea" ||
          tag === "select" ||
          target?.isContentEditable;
        if (!isEditable) {
          e.preventDefault();
          setCmdkOpen(true);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <>
      <header className="nc-topbar">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 md:px-8">
          <div className="flex items-center gap-4 md:gap-6">
            <Link
              href="/"
              className="flex items-center gap-2 text-lg font-black tracking-[-0.04em] text-[var(--text-main)]"
            >
              <span
                className="inline-block h-4 w-4 border-2 border-[var(--border-main)] bg-[var(--color-accent)]"
                aria-hidden="true"
              />
              <span>nocaputils</span>
            </Link>

            <nav aria-label="Primary navigation" className="hidden items-center gap-1 md:flex">
              <Link
                href="/tools"
                className="px-3 py-1.5 text-sm font-semibold text-[var(--text-main)] hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)]"
              >
                All tools
              </Link>

              <button
                type="button"
                popoverTarget={categoriesPopoverId}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-sm font-semibold text-[var(--text-main)] hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)]"
              >
                <span>Categories</span>
                <ToolIcon name="ChevronDown" size={14} />
              </button>

              <Link
                href="/blog"
                className="px-3 py-1.5 text-sm font-semibold text-[var(--text-main)] hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)]"
              >
                Blog
              </Link>
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setCmdkOpen(true)}
              className="flex h-10 items-center gap-2 border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] px-3 text-sm font-semibold text-[var(--text-main)] hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)]"
              aria-label="Open tool search (Command K)"
              id="global-search-trigger"
            >
              <ToolIcon name="Search" size={15} />
              <span className="hidden sm:inline">Search</span>
              <kbd className="hidden border border-black/30 bg-[var(--bg-panel)] px-1.5 py-0.5 text-[11px] font-bold text-[var(--text-main)] sm:inline">
                ⌘K
              </kbd>
            </button>

            {favorites.length > 0 && (
              <Link
                href="/tools?sort=favorites"
                className="hidden h-10 items-center gap-1.5 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 text-sm font-bold text-[var(--text-main)] hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)] sm:inline-flex"
                aria-label={`${favorites.length} favorite tools`}
              >
                <ToolIcon name="Star" size={14} className="fill-current" />
                <span className="tabular-nums">{favorites.length}</span>
              </Link>
            )}

            <button
              type="button"
              popoverTarget={localPopoverId}
              className="hidden h-10 items-center gap-1.5 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 text-xs font-bold text-[var(--text-main)] hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)] lg:inline-flex"
              aria-label="Local processing privacy guarantee"
            >
              <ToolIcon name="ShieldCheck" size={14} />
              <span>Local</span>
            </button>

            <ThemeToggle />
          </div>
        </div>
      </header>

      {/* Native Categories Popover */}
      <div
        id={categoriesPopoverId}
        {...({ popover: "auto" } as Record<string, string>)}
        className="m-auto mt-16 w-[min(36rem,calc(100vw-2rem))] border-[3px] border-[var(--border-main)] bg-[var(--bg-panel)] p-4 text-[var(--text-main)] shadow-[6px_6px_0_0_var(--color-rule)]"
      >
        <div className="mb-3 flex items-center justify-between border-b border-black/15 pb-2">
          <span className="text-sm font-bold">Browse by category</span>
          <Link
            href="/tools"
            className="text-xs font-bold underline hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)]"
          >
            View all tools
          </Link>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {CATEGORIES.map((cat) => {
            const count = getToolsForCategoryHub(cat.key).filter((t) => t.status === "Live").length;
            return (
              <Link
                key={cat.key}
                href={cat.href}
                className="flex items-center justify-between gap-2 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 py-2 text-sm font-bold hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)]"
                style={{ borderLeftWidth: 5, borderLeftColor: cat.color }}
              >
                <span className="flex items-center gap-2">
                  <ToolIcon name={cat.icon} size={15} />
                  <span>{cat.shortLabel}</span>
                </span>
                <span className="text-xs font-semibold tabular-nums opacity-75">{count}</span>
              </Link>
            );
          })}
        </div>
      </div>

      {/* Native Local Privacy Popover */}
      <div
        id={localPopoverId}
        {...({ popover: "auto" } as Record<string, string>)}
        className="m-auto mt-16 w-[min(24rem,calc(100vw-2rem))] border-[3px] border-[var(--border-main)] bg-[var(--bg-panel)] p-5 text-[var(--text-main)] shadow-[6px_6px_0_0_var(--color-rule)]"
      >
        <div className="mb-2 flex items-center gap-2 text-base font-extrabold">
          <ToolIcon name="ShieldCheck" size={18} />
          <span>100% local processing</span>
        </div>
        <p className="text-sm leading-6 text-[var(--text-soft)]">
          Every tool executes directly in your browser using Canvas, Web Workers, Web Audio, Web Crypto, and WebAssembly. Your files, tokens, and text never leave your device.
        </p>
        <p className="mt-3 border-t border-black/15 pt-3 text-xs font-semibold text-[var(--text-soft)]">
          No backend servers · No accounts · No file uploads
        </p>
      </div>

      <CommandPalette open={cmdkOpen} onClose={() => setCmdkOpen(false)} />
    </>
  );
}
