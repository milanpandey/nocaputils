import ToolIcon from "@/components/ui/ToolIcon";

export interface TrustLedgerProps {
  items?: string[];
  align?: "center" | "start";
  className?: string;
}

const DEFAULT_ITEMS = [
  "100% Free",
  "No Watermark",
  "No Sign-In",
  "100% Private · Zero Servers",
];

export default function TrustLedger({
  items = DEFAULT_ITEMS,
  align = "start",
  className = "",
}: TrustLedgerProps) {
  return (
    <ul
      aria-label="Privacy and usage guarantees"
      className={`flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-bold text-[var(--text-main)] ${
        align === "center" ? "justify-center" : "justify-start"
      } ${className}`}
    >
      {items.map((item, idx) => (
        <li
          key={item}
          className={`inline-flex items-center gap-1.5 whitespace-nowrap ${
            idx > 0
              ? "sm:border-l sm:border-black/20 sm:pl-4 dark:sm:border-white/20"
              : ""
          }`}
        >
          <span
            className="inline-flex h-4 w-4 shrink-0 items-center justify-center border border-[var(--border-main)] bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
            aria-hidden="true"
          >
            <ToolIcon name="Check" size={11} strokeWidth={3} />
          </span>
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}
