"use client";

import { useState, useMemo } from "react";
import ToolPageShell from "@/components/ToolPageShell";
import ToolIcon from "@/components/ui/ToolIcon";
import { useHandoffFiles } from "@/hooks/useHandoffFiles";

const HOW_IT_WORKS = [
  "Paste your original text on the left and the modified text on the right, or click Try Sample to preview a comparison.",
  "Switch between Split View (side-by-side with inline character-level highlights) and Unified View (compact +/- diff).",
  "Toggle Trim Whitespace or Ignore Case to filter out formatting-only noise.",
  "Added, removed, and unchanged line counts update instantaneously inside your browser.",
];

const FAQS = [
  {
    question: "Is my code or text ever uploaded to a server?",
    answer:
      "No. Both the line-level LCS diff and the inline character-level diff run completely client-side in your browser memory.",
  },
  {
    question: "How does it handle very large files?",
    answer:
      "Common prefix and suffix lines are trimmed first in O(n) time, and if the remaining changed region exceeds the DP matrix bound, the comparator falls back safely to a bounded diff to prevent browser stalls.",
  },
  {
    question: "When are character-level highlights shown?",
    answer:
      "In Split View, paired removed and added lines up to 500 characters each are diffed at the character level so exact inline edits stand out.",
  },
];

type DiffType = "equal" | "added" | "removed";
type ViewMode = "split" | "unified";

interface DiffLine {
  type: DiffType;
  oldLine?: number;
  newLine?: number;
  text: string;
}

const MAX_DP_CELLS = 1_500_000;

/**
 * Line diff with common prefix/suffix trimming, O(n) push/reverse backtracking,
 * and a bounded fallback when comparing huge multi-thousand-line inputs.
 */
function computeDiff(
  oldText: string,
  newText: string,
  options: { trimWhitespace: boolean; caseInsensitive: boolean }
): DiffLine[] {
  const oldLines = oldText.split("\n");
  const newLines = newText.split("\n");

  const normalize = (line: string) => {
    let l = options.trimWhitespace ? line.trim() : line;
    if (options.caseInsensitive) l = l.toLowerCase();
    return l;
  };

  const oldNorm = oldLines.map(normalize);
  const newNorm = newLines.map(normalize);

  // Strip shared prefix and suffix first so unchanged blocks cost O(n)
  let prefixLen = 0;
  const minLen = Math.min(oldLines.length, newLines.length);
  while (prefixLen < minLen && oldNorm[prefixLen] === newNorm[prefixLen]) {
    prefixLen++;
  }

  let suffixLen = 0;
  while (
    suffixLen < minLen - prefixLen &&
    oldNorm[oldLines.length - 1 - suffixLen] === newNorm[newLines.length - 1 - suffixLen]
  ) {
    suffixLen++;
  }

  const prefix: DiffLine[] = [];
  for (let p = 0; p < prefixLen; p++) {
    prefix.push({ type: "equal", oldLine: p + 1, newLine: p + 1, text: oldLines[p] });
  }

  const m = oldLines.length - prefixLen - suffixLen;
  const n = newLines.length - prefixLen - suffixLen;
  const middleReversed: DiffLine[] = [];

  if (m === 0) {
    for (let j = n; j > 0; j--) {
      middleReversed.push({ type: "added", newLine: prefixLen + j, text: newLines[prefixLen + j - 1] });
    }
  } else if (n === 0) {
    for (let i = m; i > 0; i--) {
      middleReversed.push({ type: "removed", oldLine: prefixLen + i, text: oldLines[prefixLen + i - 1] });
    }
  } else if (m * n > MAX_DP_CELLS) {
    // Bounded line-by-line fallback for massive inputs to prevent main-thread stalls / OOM
    for (let k = n; k > 0; k--) {
      middleReversed.push({ type: "added", newLine: prefixLen + k, text: newLines[prefixLen + k - 1] });
    }
    for (let k = m; k > 0; k--) {
      middleReversed.push({ type: "removed", oldLine: prefixLen + k, text: oldLines[prefixLen + k - 1] });
    }
  } else {
    const stride = n + 1;
    const dp = new Int32Array((m + 1) * stride);

    for (let i = 1; i <= m; i++) {
      const rowOffset = i * stride;
      const prevRowOffset = (i - 1) * stride;
      const oNorm = oldNorm[prefixLen + i - 1];
      for (let j = 1; j <= n; j++) {
        if (oNorm === newNorm[prefixLen + j - 1]) {
          dp[rowOffset + j] = dp[prevRowOffset + j - 1] + 1;
        } else {
          const up = dp[prevRowOffset + j];
          const left = dp[rowOffset + j - 1];
          dp[rowOffset + j] = up >= left ? up : left;
        }
      }
    }

    let i = m;
    let j = n;
    while (i > 0 || j > 0) {
      if (i > 0 && j > 0 && oldNorm[prefixLen + i - 1] === newNorm[prefixLen + j - 1]) {
        middleReversed.push({
          type: "equal",
          oldLine: prefixLen + i,
          newLine: prefixLen + j,
          text: oldLines[prefixLen + i - 1],
        });
        i--;
        j--;
      } else if (j > 0 && (i === 0 || dp[i * stride + (j - 1)] >= dp[(i - 1) * stride + j])) {
        middleReversed.push({ type: "added", newLine: prefixLen + j, text: newLines[prefixLen + j - 1] });
        j--;
      } else if (i > 0) {
        middleReversed.push({ type: "removed", oldLine: prefixLen + i, text: oldLines[prefixLen + i - 1] });
        i--;
      }
    }
  }

  middleReversed.reverse();
  const suffix: DiffLine[] = [];
  for (let s = 0; s < suffixLen; s++) {
    const oldIdx = oldLines.length - suffixLen + s;
    const newIdx = newLines.length - suffixLen + s;
    suffix.push({ type: "equal", oldLine: oldIdx + 1, newLine: newIdx + 1, text: oldLines[oldIdx] });
  }

  return [...prefix, ...middleReversed, ...suffix];
}

/** Character-level diff for inline highlight within a single line pair */
function charDiff(oldStr: string, newStr: string): { oldSegments: { text: string; changed: boolean }[]; newSegments: { text: string; changed: boolean }[] } {
  // Simple character-level LCS
  const m = oldStr.length;
  const n = newStr.length;

  // For very long lines, fall back to no char-level diff
  if (m > 500 || n > 500) {
    return {
      oldSegments: [{ text: oldStr, changed: true }],
      newSegments: [{ text: newStr, changed: true }],
    };
  }

  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (oldStr[i - 1] === newStr[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1]);
      }
    }
  }

  // Backtrack using push() + reverse() to avoid O(n^2) Array.unshift
  const opsReversed: { type: "eq" | "del" | "ins"; char: string }[] = [];
  let i = m, j = n;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && oldStr[i - 1] === newStr[j - 1]) {
      opsReversed.push({ type: "eq", char: oldStr[i - 1] });
      i--; j--;
    } else if (j > 0 && (i === 0 || dp[i][j - 1] >= dp[i - 1][j])) {
      opsReversed.push({ type: "ins", char: newStr[j - 1] });
      j--;
    } else {
      opsReversed.push({ type: "del", char: oldStr[i - 1] });
      i--;
    }
  }
  const ops = opsReversed.reverse();

  // Build segments
  const oldSegments: { text: string; changed: boolean }[] = [];
  const newSegments: { text: string; changed: boolean }[] = [];

  let currentOldText = "";
  let currentOldChanged = false;
  let currentNewText = "";
  let currentNewChanged = false;

  for (const op of ops) {
    if (op.type === "eq") {
      if (currentOldChanged && currentOldText) { oldSegments.push({ text: currentOldText, changed: true }); currentOldText = ""; }
      if (currentNewChanged && currentNewText) { newSegments.push({ text: currentNewText, changed: true }); currentNewText = ""; }
      currentOldChanged = false;
      currentNewChanged = false;
      currentOldText += op.char;
      currentNewText += op.char;
    } else if (op.type === "del") {
      if (!currentOldChanged && currentOldText) { oldSegments.push({ text: currentOldText, changed: false }); currentOldText = ""; }
      currentOldChanged = true;
      currentOldText += op.char;
    } else {
      if (!currentNewChanged && currentNewText) { newSegments.push({ text: currentNewText, changed: false }); currentNewText = ""; }
      currentNewChanged = true;
      currentNewText += op.char;
    }
  }
  if (currentOldText) oldSegments.push({ text: currentOldText, changed: currentOldChanged });
  if (currentNewText) newSegments.push({ text: currentNewText, changed: currentNewChanged });

  return { oldSegments, newSegments };
}

const SAMPLE_OLD = `function greet(name) {
  console.log("Hello, " + name);
  return true;
}

const x = 42;
const y = "world";`;

const SAMPLE_NEW = `function greet(name, greeting) {
  console.log(greeting + ", " + name + "!");
  return true;
}

const x = 100;
const y = "world";
const z = "new line";`;

export default function DiffComparatorClient() {
  const [oldText, setOldText] = useState("");
  const [newText, setNewText] = useState("");

  useHandoffFiles((files) => {
    if (files[0]) void files[0].text().then((t) => setOldText(t));
    if (files[1]) void files[1].text().then((t) => setNewText(t));
  });
  const [viewMode, setViewMode] = useState<ViewMode>("split");
  const [trimWhitespace, setTrimWhitespace] = useState(false);
  const [caseInsensitive, setCaseInsensitive] = useState(false);

  const diff = useMemo(
    () => computeDiff(oldText, newText, { trimWhitespace, caseInsensitive }),
    [oldText, newText, trimWhitespace, caseInsensitive]
  );

  const stats = useMemo(() => {
    let added = 0, removed = 0, unchanged = 0;
    for (const line of diff) {
      if (line.type === "added") added++;
      else if (line.type === "removed") removed++;
      else unchanged++;
    }
    return { added, removed, unchanged };
  }, [diff]);

  const hasContent = oldText.length > 0 || newText.length > 0;

  const loadSample = () => {
    setOldText(SAMPLE_OLD);
    setNewText(SAMPLE_NEW);
  };

  const toolState = hasContent ? "ready" : "idle";
  const statusText = hasContent
    ? `${stats.added} added · ${stats.removed} removed · ${stats.unchanged} unchanged · ${viewMode === "split" ? "Split" : "Unified"} view`
    : "Paste original and modified text to compare";

  return (
    <ToolPageShell
      toolId="diff-comparator"
      statusText={statusText}
      toolState={toolState}
      howItWorks={HOW_IT_WORKS}
      faqs={FAQS}
    >
      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={`neo-button px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider transition-colors ${
              viewMode === "split" ? "bg-[#3B82F6] text-white" : "bg-[var(--bg-panel-muted)]"
            }`}
            onClick={() => setViewMode("split")}
            id="diff-view-split"
          >
            Split View
          </button>
          <button
            type="button"
            className={`neo-button px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider transition-colors ${
              viewMode === "unified" ? "bg-[#3B82F6] text-white" : "bg-[var(--bg-panel-muted)]"
            }`}
            onClick={() => setViewMode("unified")}
            id="diff-view-unified"
          >
            Unified View
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={`neo-button px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider transition-colors ${
              trimWhitespace ? "bg-[#3B82F6] text-white" : "bg-[var(--bg-panel-muted)]"
            }`}
            onClick={() => setTrimWhitespace(!trimWhitespace)}
            id="diff-trim-ws"
          >
            Trim Whitespace
          </button>
          <button
            type="button"
            className={`neo-button px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider transition-colors ${
              caseInsensitive ? "bg-[#3B82F6] text-white" : "bg-[var(--bg-panel-muted)]"
            }`}
            onClick={() => setCaseInsensitive(!caseInsensitive)}
            id="diff-case-insensitive"
          >
            Ignore Case
          </button>
          <button
            type="button"
            className="neo-button inline-flex items-center gap-1.5 px-3 py-1.5 text-[10px] font-black uppercase tracking-wider bg-[var(--bg-panel-muted)] transition-colors"
            onClick={loadSample}
            id="diff-sample-btn"
          >
            <ToolIcon name="Sparkles" size={13} />
            <span>Try Sample</span>
          </button>
        </div>
      </div>

      {/* Input panels */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="neo-panel p-4">
          <label htmlFor="diff-old" className="mb-2 block text-xs font-black uppercase tracking-[0.15em]">
            Original
          </label>
          <textarea
            id="diff-old"
            className="dev-tool-textarea font-mono text-sm"
            rows={12}
            value={oldText}
            onChange={(e) => setOldText(e.target.value)}
            placeholder="Paste original text..."
            spellCheck={false}
          />
        </div>
        <div className="neo-panel p-4">
          <label htmlFor="diff-new" className="mb-2 block text-xs font-black uppercase tracking-[0.15em]">
            Modified
          </label>
          <textarea
            id="diff-new"
            className="dev-tool-textarea font-mono text-sm"
            rows={12}
            value={newText}
            onChange={(e) => setNewText(e.target.value)}
            placeholder="Paste modified text..."
            spellCheck={false}
          />
        </div>
      </div>

      {/* Stats */}
      {hasContent && (
        <div className="neo-panel flex flex-wrap items-center justify-center gap-6 p-4">
          <div className="flex items-center gap-2">
            <span className="inline-block h-3 w-3 rounded-full" style={{ background: "#54d88d" }} />
            <span className="text-xs font-bold uppercase tracking-wider tabular-nums">
              {stats.added} Added
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-block h-3 w-3 rounded-full" style={{ background: "#E63946" }} />
            <span className="text-xs font-bold uppercase tracking-wider tabular-nums">
              {stats.removed} Removed
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-block h-3 w-3 rounded-full" style={{ background: "#666" }} />
            <span className="text-xs font-bold uppercase tracking-wider tabular-nums">
              {stats.unchanged} Unchanged
            </span>
          </div>
        </div>
      )}

      {/* Diff Output */}
      {hasContent && diff.length > 0 && (
        <div className="neo-panel overflow-hidden">
          <div className="border-b-4 border-[var(--border-main)] px-6 py-3 bg-[var(--bg-panel-muted)]">
            <span className="text-xs font-black uppercase tracking-[0.2em]">
              {viewMode === "split" ? "Side-by-Side" : "Unified"} Diff
            </span>
          </div>
          <div className="overflow-x-auto">
            {viewMode === "split" ? (
              <SplitDiffView diff={diff} oldText={oldText} newText={newText} />
            ) : (
              <UnifiedDiffView diff={diff} />
            )}
          </div>
        </div>
      )}
    </ToolPageShell>
  );
}

function SplitDiffView({ diff }: { diff: DiffLine[]; oldText: string; newText: string }) {
  // Pair up removed/added for char-level diff
  const rows: { left: DiffLine | null; right: DiffLine | null }[] = [];
  let i = 0;
  while (i < diff.length) {
    const line = diff[i];
    if (line.type === "equal") {
      rows.push({ left: line, right: line });
      i++;
    } else if (line.type === "removed") {
      // Look ahead for corresponding "added"
      if (i + 1 < diff.length && diff[i + 1].type === "added") {
        rows.push({ left: line, right: diff[i + 1] });
        i += 2;
      } else {
        rows.push({ left: line, right: null });
        i++;
      }
    } else {
      rows.push({ left: null, right: line });
      i++;
    }
  }

  return (
    <table className="dev-tool-diff-table w-full">
      <tbody>
        {rows.map((row, idx) => {
          const leftLine = row.left;
          const rightLine = row.right;

          // Char-level diff for changed pairs
          let leftSegments: { text: string; changed: boolean }[] | null = null;
          let rightSegments: { text: string; changed: boolean }[] | null = null;
          if (leftLine?.type === "removed" && rightLine?.type === "added") {
            const cd = charDiff(leftLine.text, rightLine.text);
            leftSegments = cd.oldSegments;
            rightSegments = cd.newSegments;
          }

          return (
            <tr key={idx}>
              <td className="dev-tool-diff-linenum">{leftLine?.oldLine ?? ""}</td>
              <td
                className={`dev-tool-diff-cell ${
                  leftLine?.type === "removed" ? "dev-tool-diff-removed" : leftLine?.type === "equal" ? "" : "dev-tool-diff-empty"
                }`}
              >
                {leftSegments ? (
                  <code>
                    {leftSegments.map((seg, si) => (
                      <span key={si} className={seg.changed ? "dev-tool-diff-char-del" : ""}>{seg.text}</span>
                    ))}
                  </code>
                ) : (
                  <code>{leftLine?.text ?? ""}</code>
                )}
              </td>
              <td className="dev-tool-diff-linenum">{rightLine?.newLine ?? ""}</td>
              <td
                className={`dev-tool-diff-cell ${
                  rightLine?.type === "added" ? "dev-tool-diff-added" : rightLine?.type === "equal" ? "" : "dev-tool-diff-empty"
                }`}
              >
                {rightSegments ? (
                  <code>
                    {rightSegments.map((seg, si) => (
                      <span key={si} className={seg.changed ? "dev-tool-diff-char-add" : ""}>{seg.text}</span>
                    ))}
                  </code>
                ) : (
                  <code>{rightLine?.text ?? ""}</code>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function UnifiedDiffView({ diff }: { diff: DiffLine[] }) {
  return (
    <div className="p-0">
      {diff.map((line, idx) => (
        <div
          key={idx}
          className={`dev-tool-diff-unified-row ${
            line.type === "added"
              ? "dev-tool-diff-added"
              : line.type === "removed"
              ? "dev-tool-diff-removed"
              : ""
          }`}
        >
          <span className="dev-tool-diff-linenum-unified">
            {line.type === "removed" ? line.oldLine : line.type === "added" ? line.newLine : line.oldLine}
          </span>
          <span className="dev-tool-diff-symbol">
            {line.type === "added" ? "+" : line.type === "removed" ? "−" : " "}
          </span>
          <code className="dev-tool-diff-unified-text">{line.text}</code>
        </div>
      ))}
    </div>
  );
}
