"use client";

import Link from "next/link";
import ToolIcon from "@/components/ui/ToolIcon";
import { getCategoryMeta, LIVE_TOOLS, type ToolEntry } from "@/lib/toolRegistry";
import { useLocalToolkitState } from "@/hooks/useLocalToolkitState";

export default function PinnedRecentStrip() {
  const { favorites, recents, clearLocalData } = useLocalToolkitState();

  const pinned = favorites
    .map((id) => LIVE_TOOLS.find((t) => t.id === id))
    .filter((t): t is ToolEntry => Boolean(t));

  const recent = recents
    .map((r) => LIVE_TOOLS.find((t) => t.id === r.id))
    .filter((t): t is ToolEntry => t !== undefined && !favorites.includes(t.id))
    .slice(0, 6);

  const combined = [...pinned, ...recent].slice(0, 8);
  if (combined.length === 0) return null;

  return (
    <section className="mb-16 w-full max-w-6xl" aria-label="Pinned and recent tools">
      <div className="mb-4 flex items-center justify-between gap-4">
        <h2 className="text-xl font-black uppercase tracking-[-0.03em] text-[var(--text-main)]">
          Your workspace
        </h2>
        <button
          type="button"
          onClick={clearLocalData}
          className="text-xs font-semibold text-[var(--text-soft)] underline hover:text-[var(--text-main)]"
        >
          Clear local history
        </button>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {combined.map((tool) => {
          const cat = getCategoryMeta(tool.category);
          const isPinned = favorites.includes(tool.id);
          return (
            <Link
              key={tool.id}
              href={tool.href}
              className="flex items-center gap-3 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3.5 py-2.5 hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)]"
              style={{ borderLeftWidth: 5, borderLeftColor: cat?.color ?? "var(--color-accent)" }}
            >
              <ToolIcon name={tool.icon} size={16} className="shrink-0" />
              <span className="min-w-0 flex-1 truncate text-sm font-bold">
                {tool.name}
              </span>
              {isPinned && (
                <ToolIcon name="Star" size={13} className="shrink-0 fill-current" />
              )}
            </Link>
          );
        })}
      </div>
    </section>
  );
}
