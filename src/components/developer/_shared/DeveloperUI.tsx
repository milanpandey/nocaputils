"use client";

import { useState, useCallback, useRef } from "react";
import ToolIcon, { type IconName } from "@/components/ui/ToolIcon";

export function useCopyFeedback(timeoutMs = 1800) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const copy = useCallback(
    (text: string, key = "default") => {
      if (!text) return;
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        navigator.clipboard.writeText(text).catch(() => {});
      }
      setCopiedKey(key);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopiedKey(null), timeoutMs);
    },
    [timeoutMs]
  );

  return { copiedKey, copy };
}

interface CopyButtonProps {
  text: string;
  label?: string;
  copiedLabel?: string;
  feedbackKey?: string;
  copiedKey: string | null;
  onCopy: (text: string, key?: string) => void;
  className?: string;
  disabled?: boolean;
}

export function CopyButton({
  text,
  label = "Copy",
  copiedLabel = "Copied",
  feedbackKey = "default",
  copiedKey,
  onCopy,
  className = "",
  disabled = false,
}: CopyButtonProps) {
  const isCopied = copiedKey === feedbackKey;
  return (
    <button
      type="button"
      onClick={() => onCopy(text, feedbackKey)}
      disabled={disabled || !text}
      className={`neo-button inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold ${
        isCopied
          ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
          : "bg-[var(--bg-panel)] text-[var(--text-main)]"
      } ${className}`}
    >
      <ToolIcon name={isCopied ? "Check" : "Copy"} size={13} />
      <span>{isCopied ? copiedLabel : label}</span>
    </button>
  );
}

export interface TabOption<T extends string> {
  id: T;
  label: string;
  icon: IconName;
  badge?: string;
}

interface StudioTabBarProps<T extends string> {
  tabs: TabOption<T>[];
  active: T;
  onChange: (id: T) => void;
  ariaLabel: string;
}

export function StudioTabBar<T extends string>({
  tabs,
  active,
  onChange,
  ariaLabel,
}: StudioTabBarProps<T>) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className="flex flex-wrap gap-2"
    >
      {tabs.map((tab) => {
        const selected = tab.id === active;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(tab.id)}
            className={`neo-button inline-flex items-center gap-2 px-4 py-2 text-xs font-bold ${
              selected
                ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                : "bg-[var(--bg-panel)] text-[var(--text-main)] hover:bg-[var(--bg-panel-muted)]"
            }`}
          >
            <ToolIcon name={tab.icon} size={14} />
            <span>{tab.label}</span>
            {tab.badge && (
              <span className="border border-[var(--border-main)] bg-[var(--bg-panel)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--text-main)] tabular-nums">
                {tab.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

interface PanelHeaderProps {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}

export function PanelHeader({ title, subtitle, actions }: PanelHeaderProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b-[3px] border-[var(--border-main)] bg-[var(--bg-panel-muted)] px-4 py-2.5">
      <div className="min-w-0">
        <span className="text-xs font-bold text-[var(--text-main)]">{title}</span>
        {subtitle && (
          <span className="ml-2 text-xs font-medium text-[var(--text-soft)] tabular-nums">
            {subtitle}
          </span>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function unescapeHtml(str: string): string {
  const named: Record<string, string> = {
    amp: "&",
    lt: "<",
    gt: ">",
    quot: '"',
    apos: "'",
    nbsp: "\u00a0",
  };
  return str.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (full, entity: string) => {
    if (entity.startsWith("#x") || entity.startsWith("#X")) {
      const code = parseInt(entity.slice(2), 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : full;
    }
    if (entity.startsWith("#")) {
      const code = parseInt(entity.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : full;
    }
    return named[entity] ?? full;
  });
}

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function downloadTextFile(content: string, filename: string, mime = "text/plain;charset=utf-8") {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
