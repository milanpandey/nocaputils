"use client";

import type { MouseEventHandler } from "react";
import ToolIcon from "@/components/ui/ToolIcon";

export type UploadIconSize = "sm" | "md" | "lg";

interface UploadIconButtonProps {
  /**
   * Render as an interactive `<button>` (default) when inside a non-clickable
   * dropzone container, or as a visual `<span>` when nested inside an already
   * clickable dropzone (`<label>` or `<div role="button">`) to avoid nested
   * interactive controls while keeping the identical yellow upload button UI.
   */
  as?: "button" | "span";
  onClick?: MouseEventHandler<HTMLButtonElement>;
  size?: UploadIconSize;
  ariaLabel?: string;
  title?: string;
  className?: string;
  disabled?: boolean;
}

const SIZE_MAP: Record<UploadIconSize, { box: string; icon: number }> = {
  sm: { box: "h-9 w-9", icon: 16 },
  md: { box: "h-12 w-12", icon: 22 },
  lg: { box: "h-16 w-16", icon: 28 },
};

export default function UploadIconButton({
  as = "button",
  onClick,
  size = "md",
  ariaLabel = "Choose file",
  title,
  className = "",
  disabled = false,
}: UploadIconButtonProps) {
  const { box, icon } = SIZE_MAP[size];
  const baseClass =
    `neo-button inline-flex shrink-0 items-center justify-center bg-[var(--color-accent)] text-[var(--color-accent-ink)] ${box} ${className}`.trim();

  if (as === "span") {
    return (
      <span className={baseClass} aria-hidden="true">
        <ToolIcon name="Upload" size={icon} />
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      title={title ?? ariaLabel}
      className={baseClass}
    >
      <ToolIcon name="Upload" size={icon} />
    </button>
  );
}
