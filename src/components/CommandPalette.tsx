"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import ToolIcon from "@/components/ui/ToolIcon";
import {
  getCategoryMeta,
  LIVE_TOOLS,
  searchTools,
  type ToolEntry,
} from "@/lib/toolRegistry";
import { useLocalToolkitState } from "@/hooks/useLocalToolkitState";
import { gsap, MOTION } from "@/lib/motion/gsap";

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

function highlightMatch(text: string, query: string): React.ReactNode {
  const q = query.trim();
  if (!q) return text;
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx === -1) return text;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="nc-cmdk-mark">{text.slice(idx, idx + q.length)}</mark>
      {text.slice(idx + q.length)}
    </>
  );
}

export default function CommandPalette({ open, onClose }: CommandPaletteProps) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const highlightRef = useRef<HTMLDivElement>(null);
  const quickYRef = useRef<((v: number) => void) | null>(null);

  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [announcement, setAnnouncement] = useState("");
  const { favorites, recents, isFavorite, toggleFavorite } = useLocalToolkitState();

  const items = useMemo<ToolEntry[]>(() => {
    const q = query.trim();
    if (q) {
      return searchTools(q).filter((t) => t.status === "Live").slice(0, 24);
    }
    const favTools = favorites
      .map((id) => LIVE_TOOLS.find((t) => t.id === id))
      .filter((t): t is ToolEntry => Boolean(t));
    const recentTools = recents
      .map((r) => LIVE_TOOLS.find((t) => t.id === r.id))
      .filter((t): t is ToolEntry => t !== undefined && !favorites.includes(t.id));
    const popularFallback = LIVE_TOOLS.filter(
      (t) => t.isPopular && !favorites.includes(t.id) && !recents.some((r) => r.id === t.id)
    );
    return [...favTools, ...recentTools, ...popularFallback].slice(0, 14);
  }, [query, favorites, recents]);

  const safeIndex = Math.min(activeIndex, Math.max(0, items.length - 1));

  // Debounced screen-reader announcement of result count
  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      setAnnouncement(
        query.trim()
          ? `${items.length} matching tool${items.length === 1 ? "" : "s"}`
          : `Showing ${items.length} pinned, recent, and popular tools`
      );
    }, 250);
    return () => window.clearTimeout(timer);
  }, [items.length, open, query]);

  // Open/close native modal dialog with GSAP motion
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (open && !dialog.open) {
      dialog.showModal();
      inputRef.current?.focus();
      if (!reduced) {
        gsap.fromTo(
          dialog,
          { opacity: 0, scale: 0.96, y: -8 },
          { opacity: 1, scale: 1, y: 0, duration: MOTION.short, ease: MOTION.out, clearProps: "transform" }
        );
      }
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const handleClose = useCallback(() => {
    setQuery("");
    setActiveIndex(0);
    onClose();
  }, [onClose]);

  // Safari fallback for closedby="any"
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || typeof HTMLDialogElement === "undefined") return;
    if ("closedBy" in HTMLDialogElement.prototype) return;

    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) dialog.close();
    };
    dialog.addEventListener("pointerdown", onDown);
    dialog.addEventListener("pointerup", onUp);
    return () => {
      dialog.removeEventListener("pointerdown", onDown);
      dialog.removeEventListener("pointerup", onUp);
    };
  }, []);

  // Track keyboard highlight bar with gsap.quickTo
  useEffect(() => {
    const bar = highlightRef.current;
    const list = listRef.current;
    if (!open || !bar || !list || items.length === 0) return;

    const row = list.querySelector<HTMLElement>(`[data-cmdk-idx="${safeIndex}"]`);
    if (!row) return;

    const targetY = row.offsetTop;
    const targetH = row.offsetHeight;
    bar.style.height = `${targetH}px`;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      gsap.set(bar, { y: targetY, opacity: 1 });
    } else {
      if (!quickYRef.current) {
        quickYRef.current = gsap.quickTo(bar, "y", { duration: MOTION.micro, ease: MOTION.out });
      }
      quickYRef.current(targetY);
      gsap.set(bar, { opacity: 1 });
    }

    row.scrollIntoView({ block: "nearest" });
  }, [items.length, open, safeIndex]);

  const navigateToTool = useCallback(
    (tool: ToolEntry) => {
      handleClose();
      router.push(tool.href);
    },
    [handleClose, router]
  );

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (items.length ? (prev + 1) % items.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) => (items.length ? (prev - 1 + items.length) % items.length : 0));
    } else if (e.key === "Enter" && items[safeIndex]) {
      e.preventDefault();
      navigateToTool(items[safeIndex]);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="nc-cmdk"
      aria-label="Search tools and commands"
      {...({ closedby: "any" } as Record<string, string>)}
      onClose={handleClose}
      onKeyDown={handleKeyDown}
    >
      <div className="flex items-center gap-3 border-b-[3px] border-[var(--border-main)] bg-[var(--bg-panel)] px-4 py-3">
        <ToolIcon name="Search" size={18} className="shrink-0 text-[var(--text-soft)]" />
        <input
          ref={inputRef}
          type="text"
          role="searchbox"
          autoComplete="off"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActiveIndex(0);
          }}
          placeholder="Search tools, formats (PDF, WebP, JWT), or engines..."
          aria-label="Search all tools"
          className="w-full bg-transparent text-base font-semibold text-[var(--text-main)] outline-none placeholder:text-[var(--text-soft)] placeholder:font-normal"
          autoFocus
        />
        <button
          type="button"
          onClick={handleClose}
          className="flex h-8 w-8 shrink-0 items-center justify-center border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] text-[var(--text-main)] hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)]"
          aria-label="Close search dialog"
        >
          <ToolIcon name="X" size={16} />
        </button>
      </div>

      <div className="sr-only" role="status" aria-live="polite">
        {announcement}
      </div>

      <div
        ref={listRef}
        className="relative max-h-[24rem] overflow-y-auto bg-[var(--bg-panel)]"
        role="listbox"
        aria-label="Matching tools"
      >
        {items.length > 0 && (
          <div
            ref={highlightRef}
            aria-hidden="true"
            className="pointer-events-none absolute left-0 right-0 top-0 bg-[var(--color-accent)] opacity-0"
          />
        )}

        {items.length === 0 ? (
          <div className="p-8 text-center text-sm font-medium text-[var(--text-soft)]">
            No matching tools for &ldquo;{query}&rdquo;. Try a format like PDF, PNG, CSV, or AES.
          </div>
        ) : (
          items.map((tool, idx) => {
            const cat = getCategoryMeta(tool.category);
            const active = idx === safeIndex;
            const fav = isFavorite(tool.id);
            return (
              <div
                key={tool.id}
                data-cmdk-idx={idx}
                role="option"
                aria-selected={active}
                onMouseEnter={() => setActiveIndex(idx)}
                className={`relative z-10 flex items-center gap-3 border-b border-black/10 px-4 py-3 ${
                  active ? "text-[var(--color-accent-ink)]" : "text-[var(--text-main)]"
                }`}
              >
                <button
                  type="button"
                  onClick={() => navigateToTool(tool)}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                >
                  <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] text-[var(--text-main)]"
                    style={{ borderLeftWidth: 4, borderLeftColor: cat?.color ?? "var(--color-accent)" }}
                  >
                    <ToolIcon name={tool.icon} size={15} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold">
                      {highlightMatch(tool.name, query)}
                    </span>
                    <span
                      className={`block truncate text-xs ${
                        active ? "text-[#1f2937]" : "text-[var(--text-soft)]"
                      }`}
                    >
                      {cat?.shortLabel} · {highlightMatch(tool.description, query)}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleFavorite(tool.id);
                  }}
                  aria-label={fav ? `Remove ${tool.name} from favorites` : `Pin ${tool.name} to favorites`}
                  aria-pressed={fav}
                  className={`flex h-8 w-8 shrink-0 items-center justify-center border border-transparent hover:border-[var(--border-main)] ${
                    fav ? "text-[var(--color-ink)]" : "opacity-55 hover:opacity-100"
                  }`}
                >
                  <ToolIcon
                    name="Star"
                    size={15}
                    className={fav ? "fill-current" : undefined}
                  />
                </button>
              </div>
            );
          })
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t-[2px] border-[var(--border-main)] bg-[var(--bg-panel-muted)] px-4 py-2 text-xs font-medium text-[var(--text-soft)]">
        <span>Use arrow keys to select, Enter to open, Esc to close</span>
        <span className="font-semibold text-[var(--text-main)] tabular-nums">
          {LIVE_TOOLS.length} local tools
        </span>
      </div>
    </dialog>
  );
}
