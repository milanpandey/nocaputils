"use client";

import { useState, useMemo, useEffect } from "react";
import ToolPageShell from "@/components/ToolPageShell";
import ToolIcon from "@/components/ui/ToolIcon";
import { useHandoffFiles } from "@/hooks/useHandoffFiles";

const HOW_IT_WORKS = [
  "Type a JavaScript regular expression pattern and toggle flags such as Global (g), Case Insensitive (i), Multiline (m), Dot All (s), or Unicode (u).",
  "Paste or drop a test string to see live syntax-highlighted matches and capture group tables.",
  "Open the built-in Regex Cheat Sheet to insert common tokens or ready-made patterns for emails, URLs, IPv4 addresses, UUIDs, and phone numbers.",
  "Matching runs off the main thread inside a Web Worker with a 250ms ReDoS timeout so slow patterns never freeze your tab.",
];

const FAQS = [
  {
    question: "Which regex flavor is used?",
    answer:
      "Patterns are evaluated using your browser's native JavaScript RegExp engine inside an isolated Web Worker.",
  },
  {
    question: "Why did my pattern time out after 250ms?",
    answer:
      "To protect your browser from catastrophic backtracking (ReDoS), the tester terminates any worker execution that exceeds 250ms.",
  },
  {
    question: "Is my test string sent anywhere?",
    answer:
      "No. All regex compilation, matching, and capture group extraction run 100% locally in your browser with zero uploads.",
  },
];

interface MatchInfo {
  index: number;
  match: string;
  groups: { [key: string]: string | undefined };
  captures: (string | undefined)[];
}

const REGEX_WORKER_SOURCE = `
self.onmessage = function(e) {
  const { pattern, flags, testString } = e.data;
  try {
    const ensuredFlags = flags.includes("g") ? flags : flags + "g";
    const regex = new RegExp(pattern, ensuredFlags);
    const results = [];
    let m;
    while ((m = regex.exec(testString)) !== null) {
      results.push({
        index: m.index,
        match: m[0],
        groups: m.groups || {},
        captures: Array.prototype.slice.call(m, 1),
      });
      if (m[0].length === 0) regex.lastIndex++;
      if (results.length > 200) break;
    }
    self.postMessage({ matches: results, error: null });
  } catch (err) {
    self.postMessage({ matches: [], error: err && err.message ? err.message : String(err) });
  }
};
`;

const CHEATSHEET = [
  { category: "Characters", items: [
    { pattern: ".", desc: "Any character except newline" },
    { pattern: "\\d", desc: "Digit [0-9]" },
    { pattern: "\\D", desc: "Non-digit" },
    { pattern: "\\w", desc: "Word char [a-zA-Z0-9_]" },
    { pattern: "\\W", desc: "Non-word char" },
    { pattern: "\\s", desc: "Whitespace" },
    { pattern: "\\S", desc: "Non-whitespace" },
  ]},
  { category: "Anchors", items: [
    { pattern: "^", desc: "Start of string/line" },
    { pattern: "$", desc: "End of string/line" },
    { pattern: "\\b", desc: "Word boundary" },
  ]},
  { category: "Quantifiers", items: [
    { pattern: "*", desc: "0 or more" },
    { pattern: "+", desc: "1 or more" },
    { pattern: "?", desc: "0 or 1" },
    { pattern: "{n}", desc: "Exactly n" },
    { pattern: "{n,m}", desc: "Between n and m" },
    { pattern: "*?", desc: "Lazy 0 or more" },
  ]},
  { category: "Groups", items: [
    { pattern: "(abc)", desc: "Capture group" },
    { pattern: "(?:abc)", desc: "Non-capturing group" },
    { pattern: "(?<name>abc)", desc: "Named capture group" },
    { pattern: "a|b", desc: "Alternation (or)" },
  ]},
  { category: "Common Patterns", items: [
    { pattern: "^[\\w.-]+@[\\w.-]+\\.[a-zA-Z]{2,}$", desc: "Email" },
    { pattern: "https?:\\/\\/[^\\s]+", desc: "URL" },
    { pattern: "\\b\\d{1,3}(\\.\\d{1,3}){3}\\b", desc: "IPv4 Address" },
    { pattern: "[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}", desc: "UUID v4" },
    { pattern: "^\\+?[1-9]\\d{1,14}$", desc: "Phone (E.164)" },
  ]},
];

export default function RegexTesterClient() {
  const [pattern, setPattern] = useState("(\\w+)@(\\w+)\\.(\\w+)");
  const [flags, setFlags] = useState("gi");
  const [testString, setTestString] = useState("Contact us at support@example.com or sales@nocaputils.org for more info.");
  const [showCheatsheet, setShowCheatsheet] = useState(false);
  const [copied, setCopied] = useState(false);
  const [evalResult, setEvalResult] = useState<{ matches: MatchInfo[]; error: string | null }>({
    matches: [],
    error: null,
  });

  useHandoffFiles((files) => {
    const f = files[0];
    if (!f) return;
    void f.text().then((text) => setTestString(text));
  });

  const toggleFlag = (flag: string) => {
    setFlags((prev) =>
      prev.includes(flag) ? prev.replace(flag, "") : prev + flag
    );
  };

  // Run regex matching off the main thread in a Worker with a 250ms ReDoS timeout
  useEffect(() => {
    if (!pattern) return;

    let cancelled = false;
    const workerBlob = new Blob([REGEX_WORKER_SOURCE], { type: "application/javascript" });
    const workerUrl = URL.createObjectURL(workerBlob);
    const worker = new Worker(workerUrl);

    const timer = window.setTimeout(() => {
      if (cancelled) return;
      cancelled = true;
      worker.terminate();
      URL.revokeObjectURL(workerUrl);
      setEvalResult({
        matches: [],
        error: "Pattern execution timed out after 250ms (possible ReDoS backtracking).",
      });
    }, 250);

    worker.onmessage = (e: MessageEvent<{ matches: MatchInfo[]; error: string | null }>) => {
      if (cancelled) return;
      cancelled = true;
      window.clearTimeout(timer);
      worker.terminate();
      URL.revokeObjectURL(workerUrl);
      setEvalResult(e.data);
    };

    worker.onerror = (err: ErrorEvent) => {
      if (cancelled) return;
      cancelled = true;
      window.clearTimeout(timer);
      worker.terminate();
      URL.revokeObjectURL(workerUrl);
      setEvalResult({ matches: [], error: err.message || "Invalid regular expression" });
    };

    worker.postMessage({ pattern, flags, testString });

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      worker.terminate();
      URL.revokeObjectURL(workerUrl);
    };
  }, [pattern, flags, testString]);

  const matches = useMemo(() => (pattern ? evalResult.matches : []), [pattern, evalResult.matches]);
  const regexError = pattern ? evalResult.error : null;

  const highlightedText = useMemo(() => {
    if (!pattern || regexError || matches.length === 0) return null;

    const segments: React.ReactNode[] = [];
    let lastEnd = 0;

    for (let i = 0; i < matches.length; i++) {
      const m = matches[i];
      if (m.index > lastEnd) {
        segments.push(
          <span key={`text-${i}`}>{testString.slice(lastEnd, m.index)}</span>
        );
      }
      segments.push(
        <mark
          key={`match-${i}`}
          className="dev-tool-match-highlight"
          title={`Match ${i + 1}`}
        >
          {m.match}
        </mark>
      );
      lastEnd = m.index + m.match.length;
    }
    if (lastEnd < testString.length) {
      segments.push(<span key="text-end">{testString.slice(lastEnd)}</span>);
    }

    return segments;
  }, [matches, testString, pattern, regexError]);

  const copyRegex = () => {
    navigator.clipboard.writeText(`/${pattern}/${flags}`).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  const toolState = !pattern ? "idle" : regexError ? "error" : "ready";
  const statusText = !pattern
    ? "Enter a regular expression pattern"
    : regexError
      ? `Regex error: ${regexError}`
      : `/${pattern}/${flags} · ${matches.length} match${matches.length !== 1 ? "es" : ""} found`;

  return (
    <ToolPageShell
      toolId="regex-tester"
      statusText={statusText}
      toolState={toolState}
      howItWorks={HOW_IT_WORKS}
      faqs={FAQS}
    >
      {/* Pattern Input */}
      <div className="neo-panel p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="regex-pattern" className="text-xs font-black uppercase tracking-[0.15em]">
            Regular Expression
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="neo-button inline-flex items-center gap-1.5 px-3 py-1.5 text-[10px] font-black uppercase tracking-wider bg-[var(--bg-panel-muted)] transition-colors"
              onClick={() => setShowCheatsheet(!showCheatsheet)}
              id="regex-cheatsheet-btn"
            >
              <ToolIcon name="BookOpen" size={13} />
              <span>{showCheatsheet ? "Hide" : "Show"} Cheatsheet</span>
            </button>
            <button
              type="button"
              className="neo-button inline-flex items-center gap-1.5 px-3 py-1.5 text-[10px] font-black uppercase tracking-wider bg-[var(--bg-panel-muted)] transition-colors"
              onClick={copyRegex}
              id="regex-copy-btn"
            >
              <ToolIcon name={copied ? "Check" : "Copy"} size={13} />
              <span>{copied ? "Copied" : "Copy Regex"}</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-lg font-mono text-[var(--text-soft)]">/</span>
          <input
            id="regex-pattern"
            type="text"
            className="dev-tool-input flex-1 font-mono"
            value={pattern}
            onChange={(e) => setPattern(e.target.value)}
            placeholder="Enter regex pattern..."
            spellCheck={false}
          />
          <span className="text-lg font-mono text-[var(--text-soft)]">/</span>
          <span className="font-mono text-sm text-[var(--text-soft)]">{flags}</span>
        </div>

        {/* Flags */}
        <div className="mt-3 flex flex-wrap gap-2">
          {[
            { flag: "g", label: "Global" },
            { flag: "i", label: "Case Insensitive" },
            { flag: "m", label: "Multiline" },
            { flag: "s", label: "Dot All" },
            { flag: "u", label: "Unicode" },
          ].map(({ flag, label }) => (
            <button
              key={flag}
              type="button"
              className={`neo-button px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider transition-colors ${
                flags.includes(flag)
                  ? "bg-[#3B82F6] text-white"
                  : "bg-[var(--bg-panel-muted)]"
              }`}
              onClick={() => toggleFlag(flag)}
              id={`regex-flag-${flag}`}
            >
              {flag} — {label}
            </button>
          ))}
        </div>

        {regexError && (
          <div className="mt-3 flex items-center gap-2 rounded border-2 border-[#E63946] px-4 py-2" style={{ background: "rgba(230,57,70,0.1)" }}>
            <ToolIcon name="X" size={14} className="shrink-0 text-[#E63946]" />
            <span className="text-xs font-bold text-[#E63946]">{regexError}</span>
          </div>
        )}
      </div>

      {/* Test String */}
      <div className="neo-panel p-6">
        <label htmlFor="regex-test" className="mb-3 block text-xs font-black uppercase tracking-[0.15em]">
          Test String
        </label>
        <textarea
          id="regex-test"
          className="dev-tool-textarea font-mono"
          rows={5}
          value={testString}
          onChange={(e) => setTestString(e.target.value)}
          placeholder="Enter text to test against..."
          spellCheck={false}
        />
      </div>

      {/* Highlighted Result */}
      {highlightedText && (
        <div className="neo-panel p-6">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-xs font-black uppercase tracking-[0.15em]">
              Match Result
            </h2>
            <span className="text-xs font-bold tabular-nums" style={{ color: "#3B82F6" }}>
              {matches.length} match{matches.length !== 1 ? "es" : ""} found
            </span>
          </div>
          <div className="dev-tool-result-box font-mono text-sm whitespace-pre-wrap break-all leading-7">
            {highlightedText}
          </div>
        </div>
      )}

      {/* Capture Groups */}
      {matches.length > 0 && matches.some((m) => m.captures.length > 0) && (
        <div className="neo-panel p-6">
          <h2 className="mb-4 text-xs font-black uppercase tracking-[0.15em]">
            Match Details & Capture Groups
          </h2>
          <div className="overflow-x-auto">
            <table className="dev-tool-table w-full">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Match</th>
                  <th>Index</th>
                  {matches[0].captures.length > 0 &&
                    matches[0].captures.map((_, i) => (
                      <th key={i}>Group {i + 1}</th>
                    ))}
                </tr>
              </thead>
              <tbody>
                {matches.map((m, i) => (
                  <tr key={i}>
                    <td className="font-bold tabular-nums">{i + 1}</td>
                    <td className="font-mono">{m.match}</td>
                    <td className="tabular-nums">{m.index}</td>
                    {m.captures.map((cap, j) => (
                      <td key={j} className="font-mono">
                        {cap ?? <span className="text-[var(--text-soft)]">—</span>}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Cheatsheet */}
      {showCheatsheet && (
        <div className="neo-panel p-6">
          <h2 className="mb-4 flex items-center gap-2 text-xs font-black uppercase tracking-[0.15em]">
            <ToolIcon name="FileText" size={14} className="shrink-0" />
            <span>Regex Cheat Sheet</span>
          </h2>
          <div className="grid gap-6 md:grid-cols-2">
            {CHEATSHEET.map((section) => (
              <div key={section.category}>
                <h3 className="mb-2 text-[10px] font-black uppercase tracking-[0.2em]" style={{ color: "#3B82F6" }}>
                  {section.category}
                </h3>
                <div className="flex flex-col gap-1">
                  {section.items.map((item) => (
                    <button
                      key={item.pattern}
                      type="button"
                      className="flex items-center gap-3 rounded px-3 py-1.5 text-left text-xs transition-colors hover:bg-[var(--bg-panel-muted)]"
                      onClick={() => setPattern(item.pattern)}
                    >
                      <code className="dev-tool-cheatsheet-code shrink-0">{item.pattern}</code>
                      <span className="text-[var(--text-soft)]">{item.desc}</span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </ToolPageShell>
  );
}
