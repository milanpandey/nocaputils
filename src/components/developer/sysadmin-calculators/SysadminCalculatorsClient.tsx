"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import ToolPageShell from "@/components/ToolPageShell";
import ToolIcon from "@/components/ui/ToolIcon";
import { useWebMCP } from "@/hooks/useWebMCP";
import {
  CopyButton,
  PanelHeader,
  StudioTabBar,
  useCopyFeedback,
  type TabOption,
} from "@/components/developer/_shared/DeveloperUI";
import {
  TIMEZONE_LIST,
  calculateIpv4Cidr,
  chmodToOctal,
  chmodToSymbolic,
  compressIpv6,
  detectEpochMs,
  expandIpv6,
  formatInZone,
  formatRelativeTime,
  octalToChmod,
  parseBigIntInBase,
  splitIpv4Subnet,
  type ChmodState,
  type SysadminTab,
} from "./sysadminHelpers";

const TABS: TabOption<SysadminTab>[] = [
  { id: "timestamp", label: "Timestamp & Zones", icon: "Clock" },
  { id: "cidr", label: "CIDR & IPv6", icon: "Cpu" },
  { id: "chmod", label: "chmod / umask", icon: "Shield" },
  { id: "base", label: "BigInt Base", icon: "Binary" },
];

const INITIAL_CHMOD: ChmodState = {
  setuid: false,
  setgid: false,
  sticky: false,
  ownerR: true,
  ownerW: true,
  ownerX: true,
  groupR: true,
  groupW: false,
  groupX: true,
  otherR: true,
  otherW: false,
  otherX: true,
};

const HOW_IT_WORKS = [
  "Timestamp & Zones watches live Unix epoch time and auto-detects seconds, milliseconds, microseconds, or nanoseconds alongside ISO-8601, RFC-2822, relative age, and 9 global timezones.",
  "CIDR & IPv6 calculates network, broadcast, host bounds, netmask, wildcard, and binary mask for IPv4 subnets, splits into smaller prefixes, and expands or compresses IPv6 addresses.",
  "chmod / umask syncs interactive Owner/Group/Public rwx + setuid/setgid/sticky checkboxes with octal (0755), symbolic (-rwxr-xr-x), and ready-to-copy chmod/umask commands.",
  "BigInt Base converts arbitrarily large integers (including 64-bit, 128-bit, and 256-bit IDs) across binary, octal, decimal, hexadecimal, or any custom base from 2 to 36.",
];

const FAQS = [
  {
    question: "How does automatic epoch unit detection work?",
    answer:
      "Integers with 11 or fewer digits are treated as Unix seconds, 12–15 digits as milliseconds, 16–18 digits as microseconds, and 19+ digits as nanoseconds. ISO or RFC date strings are also accepted directly.",
  },
  {
    question: "Can BigInt Base handle 128-bit UUID integers or 256-bit hashes without rounding?",
    answer:
      "Yes. Calculations use native JavaScript BigInt arithmetic rather than floating-point numbers, so there is zero precision loss even for very large values.",
  },
  {
    question: "Are /31 and /32 IPv4 CIDR blocks handled properly?",
    answer:
      "Yes. Point-to-point /31 links report 2 usable hosts and single-host /32 blocks report 1 usable host following RFC 3021.",
  },
];

function SysadminCalculatorsInner() {
  const searchParams = useSearchParams();
  const initialTab = searchParams.get("tab") as SysadminTab | null;
  const validTab = initialTab && TABS.some((t) => t.id === initialTab) ? initialTab : "timestamp";

  const [activeTab, setActiveTab] = useState<SysadminTab>(validTab);
  const { copiedKey, copy } = useCopyFeedback();

  // Timestamp state
  const [nowMs, setNowMs] = useState<number | null>(null);
  const [tsInput, setTsInput] = useState("1766139734");

  useEffect(() => {
    const startId = setTimeout(() => setNowMs(Date.now()), 0);
    const interval = setInterval(() => setNowMs(Date.now()), 1000);
    return () => {
      clearTimeout(startId);
      clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    const param = searchParams.get("tab") as SysadminTab | null;
    if (param && TABS.some((t) => t.id === param)) setActiveTab(param);
  }, [searchParams]);

  // CIDR state
  const [cidrInput, setCidrInput] = useState("10.24.0.0/22");
  const [splitPrefix, setSplitPrefix] = useState(24);
  const [ipv6Input, setIpv6Input] = useState("2001:0db8:0000:0000:0000:ff00:0042:8329");

  // chmod state
  const [chmodState, setChmodState] = useState<ChmodState>(INITIAL_CHMOD);
  const [octalInput, setOctalInput] = useState("0755");

  // Base converter state
  const [baseValue, setBaseValue] = useState("deadbeefcafe");
  const [sourceBase, setSourceBase] = useState(16);
  const [customTargetBase, setCustomTargetBase] = useState(36);

  const detectedTs = useMemo(() => detectEpochMs(tsInput), [tsInput]);
  const cidr = useMemo(() => calculateIpv4Cidr(cidrInput), [cidrInput]);
  const splitSubnets = useMemo(
    () => (cidr ? splitIpv4Subnet(cidr, Math.max(cidr.prefix + 1, splitPrefix)) : []),
    [cidr, splitPrefix]
  );

  const ipv6Result = useMemo(() => {
    if (!ipv6Input.trim()) return { expanded: "", compressed: "", error: "" };
    try {
      return {
        expanded: expandIpv6(ipv6Input),
        compressed: compressIpv6(ipv6Input),
        error: "",
      };
    } catch (err) {
      return {
        expanded: "",
        compressed: "",
        error: err instanceof Error ? err.message : "Invalid IPv6 address.",
      };
    }
  }, [ipv6Input]);

  const octalStr = chmodToOctal(chmodState);
  const symbolicStr = chmodToSymbolic(chmodState);
  const umaskValue = useMemo(() => {
    const perm = parseInt(octalStr.slice(1), 8);
    const mask = (0o777 ^ perm) & 0o777;
    return mask.toString(8).padStart(4, "0");
  }, [octalStr]);

  const toggleChmod = (key: keyof ChmodState) => {
    const next = { ...chmodState, [key]: !chmodState[key] };
    setChmodState(next);
    setOctalInput(chmodToOctal(next));
  };

  const applyOctal = (val: string) => {
    setOctalInput(val);
    const parsed = octalToChmod(val);
    if (parsed) setChmodState(parsed);
  };

  const baseResult = useMemo(() => {
    try {
      const big = parseBigIntInBase(baseValue, sourceBase);
      return { ok: true as const, value: big, error: "" };
    } catch (err) {
      return { ok: false as const, value: BigInt(0), error: err instanceof Error ? err.message : "Invalid number." };
    }
  }, [baseValue, sourceBase]);

  const mcpTools = useMemo(
    () => [
      {
        name: "calculate_cidr",
        description: "Calculate IPv4 CIDR network, broadcast, host range, netmask, and usable host count.",
        inputSchema: {
          type: "object",
          properties: { cidr: { type: "string" } },
          required: ["cidr"],
        },
        execute: (args: Record<string, unknown>) => {
          const raw = String(args.cidr ?? "");
          setCidrInput(raw);
          setActiveTab("cidr");
          const res = calculateIpv4Cidr(raw);
          return res ? JSON.stringify(res) : "Invalid IPv4 CIDR notation.";
        },
      },
      {
        name: "convert_timestamp",
        description: "Convert Unix epoch (s/ms/us/ns) or ISO date string across timezones.",
        inputSchema: {
          type: "object",
          properties: { timestamp: { type: "string" } },
          required: ["timestamp"],
        },
        execute: (args: Record<string, unknown>) => {
          const raw = String(args.timestamp ?? "");
          setTsInput(raw);
          setActiveTab("timestamp");
          const res = detectEpochMs(raw);
          return res
            ? JSON.stringify({
                detectedUnit: res.unit,
                iso: res.date.toISOString(),
                utc: res.date.toUTCString(),
                seconds: res.seconds,
              })
            : "Invalid timestamp.";
        },
      },
      {
        name: "convert_number_base",
        description: "Convert an integer across bases 2-36 using arbitrary-precision BigInt.",
        inputSchema: {
          type: "object",
          properties: {
            value: { type: "string" },
            fromBase: { type: "number" },
            toBase: { type: "number" },
          },
          required: ["value", "fromBase", "toBase"],
        },
        execute: (args: Record<string, unknown>) => {
          const v = String(args.value ?? "0");
          const fb = Number(args.fromBase ?? 10);
          const tb = Number(args.toBase ?? 16);
          const big = parseBigIntInBase(v, fb);
          setBaseValue(v);
          setSourceBase(fb);
          setCustomTargetBase(tb);
          setActiveTab("base");
          return big.toString(tb);
        },
      },
    ],
    []
  );
  useWebMCP(mcpTools);

  const statusText =
    activeTab === "timestamp"
      ? detectedTs
        ? `Detected ${detectedTs.unit} · ${detectedTs.date.toISOString()}`
        : "Enter a Unix epoch or ISO date string"
      : activeTab === "cidr"
        ? cidr
          ? `${cidr.network}/${cidr.prefix} · ${cidr.usableHosts.toLocaleString()} usable host(s)`
          : "Enter a valid IPv4 CIDR (e.g. 192.168.1.0/24)"
        : activeTab === "chmod"
          ? `Octal ${octalStr} · Symbolic ${symbolicStr}`
          : baseResult.ok
            ? `BigInt base ${sourceBase} conversion ready`
            : baseResult.error;

  return (
    <ToolPageShell
      toolId="sysadmin-calculators"
      statusText={statusText}
      toolState={
        (activeTab === "cidr" && !cidr) || (activeTab === "base" && !baseResult.ok)
          ? "error"
          : "ready"
      }
      howItWorks={HOW_IT_WORKS}
      faqs={FAQS}
      actions={
        <button
          type="button"
          onClick={() => {
            if (activeTab === "timestamp") setTsInput(String(Math.floor(Date.now() / 1000)));
            else if (activeTab === "cidr") {
              setCidrInput("10.24.0.0/22");
              setSplitPrefix(24);
            } else if (activeTab === "chmod") applyOctal("0755");
            else {
              setBaseValue("deadbeefcafe");
              setSourceBase(16);
            }
          }}
          className="neo-button inline-flex h-10 items-center gap-1.5 bg-[var(--color-accent)] px-3 text-xs font-bold text-[var(--color-accent-ink)]"
        >
          <ToolIcon name="Sparkles" size={14} />
          <span>{activeTab === "timestamp" ? "Use now" : "Try sample"}</span>
        </button>
      }
    >
      <StudioTabBar
        tabs={TABS}
        active={activeTab}
        onChange={setActiveTab}
        ariaLabel="Sysadmin calculators"
      />

      {/* Timestamp Tab */}
      {activeTab === "timestamp" && (
        <div className="flex flex-col gap-4">
          <div className="neo-panel flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div className="flex items-center gap-2 text-xs font-bold">
              <ToolIcon name="Clock" size={15} />
              <span>Live Unix epoch:</span>
              <code className="bg-[var(--color-accent)] px-2 py-0.5 font-mono text-sm text-[var(--color-accent-ink)] tabular-nums">
                {nowMs !== null ? Math.floor(nowMs / 1000) : "—"}
              </code>
            </div>
            <button
              type="button"
              onClick={() => setTsInput(String(Math.floor((nowMs ?? Date.now()) / 1000)))}
              className="neo-button bg-[var(--bg-panel)] px-3 py-1 text-xs font-bold"
            >
              Snap to current time
            </button>
          </div>

          <div className="neo-panel p-4">
            <label htmlFor="ts-input" className="mb-2 block text-xs font-bold">
              Epoch (s / ms / µs / ns) or ISO-8601 / RFC-2822 date
            </label>
            <input
              id="ts-input"
              type="text"
              value={tsInput}
              onChange={(e) => setTsInput(e.target.value)}
              placeholder="1766139734 or 2026-12-19T10:22:14Z"
              className="w-full border-[3px] border-[var(--border-main)] bg-[var(--bg-panel)] px-3 py-2 font-mono text-sm tabular-nums"
            />
            {detectedTs && (
              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  { label: "Detected unit", value: detectedTs.unit },
                  { label: "ISO-8601", value: detectedTs.date.toISOString() },
                  { label: "RFC-2822", value: detectedTs.date.toUTCString() },
                  {
                    label: "Relative",
                    value: nowMs !== null ? formatRelativeTime(detectedTs.date.getTime(), nowMs) : "—",
                  },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] p-2.5"
                  >
                    <div className="text-[11px] font-bold text-[var(--text-soft)]">{item.label}</div>
                    <div className="mt-0.5 break-all font-mono text-xs font-bold tabular-nums">
                      {item.value}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {detectedTs && (
            <div className="neo-panel overflow-hidden">
              <PanelHeader title="Global timezone comparison" subtitle="9 zones" />
              <div className="grid grid-cols-1 divide-y divide-black/10 sm:grid-cols-3 sm:divide-x">
                {TIMEZONE_LIST.map((tz) => {
                  const formatted = formatInZone(detectedTs.date, tz.zone);
                  return (
                    <div key={tz.id} className="flex items-center justify-between gap-2 px-4 py-3">
                      <div>
                        <div className="text-xs font-bold text-[var(--text-soft)]">{tz.label}</div>
                        <div className="font-mono text-xs font-bold tabular-nums">{formatted}</div>
                      </div>
                      <CopyButton
                        text={formatted}
                        label="Copy"
                        copiedKey={copiedKey}
                        onCopy={copy}
                        feedbackKey={`tz-${tz.id}`}
                        className="px-2 py-1 text-[11px]"
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* CIDR & IPv6 Tab */}
      {activeTab === "cidr" && (
        <div className="flex flex-col gap-4">
          <div className="neo-panel p-4">
            <label htmlFor="cidr-input" className="mb-2 block text-xs font-bold">
              IPv4 CIDR block
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                id="cidr-input"
                type="text"
                value={cidrInput}
                onChange={(e) => setCidrInput(e.target.value)}
                placeholder="192.168.10.0/24"
                className="min-w-[14rem] flex-1 border-[3px] border-[var(--border-main)] bg-[var(--bg-panel)] px-3 py-2 font-mono text-sm tabular-nums"
              />
              {["10.0.0.0/8", "172.16.0.0/16", "192.168.1.0/24", "192.168.1.10/28"].map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setCidrInput(p)}
                  className="neo-button bg-[var(--bg-panel-muted)] px-2.5 py-1.5 font-mono text-xs font-bold"
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          {cidr && (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  { label: "Network address", value: `${cidr.network}/${cidr.prefix}` },
                  { label: "Broadcast", value: cidr.broadcast },
                  { label: "First host", value: cidr.firstHost },
                  { label: "Last host", value: cidr.lastHost },
                  { label: "Netmask", value: cidr.netmask },
                  { label: "Wildcard mask", value: cidr.wildcard },
                  { label: "Total addresses", value: cidr.totalAddresses.toLocaleString() },
                  { label: "Usable hosts", value: cidr.usableHosts.toLocaleString() },
                ].map((stat) => (
                  <div key={stat.label} className="neo-panel p-3">
                    <div className="text-[11px] font-bold text-[var(--text-soft)]">{stat.label}</div>
                    <div className="mt-1 font-mono text-sm font-bold tabular-nums">{stat.value}</div>
                  </div>
                ))}
              </div>

              <div className="neo-panel p-4">
                <div className="text-xs font-bold text-[var(--text-soft)]">Binary subnet mask</div>
                <code className="mt-1 block break-all font-mono text-sm font-bold tabular-nums">
                  {cidr.binaryMask}
                </code>
              </div>

              {cidr.prefix < 32 && (
                <div className="neo-panel overflow-hidden">
                  <PanelHeader
                    title="Subnet splitter"
                    subtitle={`Showing up to 64 subnets`}
                    actions={
                      <label className="inline-flex items-center gap-1.5 text-xs font-bold">
                        <span>Split into /</span>
                        <input
                          type="number"
                          min={cidr.prefix + 1}
                          max={32}
                          value={Math.max(cidr.prefix + 1, splitPrefix)}
                          onChange={(e) => setSplitPrefix(Number(e.target.value))}
                          className="w-16 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2 py-1 font-mono text-xs tabular-nums"
                        />
                      </label>
                    }
                  />
                  <div className="flex flex-wrap gap-2 p-4">
                    {splitSubnets.map((s) => (
                      <span
                        key={s}
                        className="border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] px-2.5 py-1 font-mono text-xs font-bold tabular-nums"
                      >
                        {s}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {/* IPv6 helper */}
          <div className="neo-panel p-4">
            <label htmlFor="ipv6-input" className="mb-2 block text-xs font-bold">
              IPv6 expand / compress helper
            </label>
            <input
              id="ipv6-input"
              type="text"
              value={ipv6Input}
              onChange={(e) => setIpv6Input(e.target.value)}
              placeholder="2001:db8::ff00:42:8329"
              className="w-full border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 py-2 font-mono text-xs"
            />
            {ipv6Result.error ? (
              <p className="mt-2 text-xs font-semibold text-rose-700 dark:text-rose-300">
                {ipv6Result.error}
              </p>
            ) : (
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-[var(--text-soft)]">Expanded</span>
                    <CopyButton text={ipv6Result.expanded} copiedKey={copiedKey} onCopy={copy} feedbackKey="v6exp" className="px-2 py-0.5 text-[10px]" />
                  </div>
                  <code className="mt-1 block break-all font-mono text-xs font-bold">{ipv6Result.expanded}</code>
                </div>
                <div className="border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-[var(--text-soft)]">Compressed</span>
                    <CopyButton text={ipv6Result.compressed} copiedKey={copiedKey} onCopy={copy} feedbackKey="v6cmp" className="px-2 py-0.5 text-[10px]" />
                  </div>
                  <code className="mt-1 block break-all font-mono text-xs font-bold">{ipv6Result.compressed}</code>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* chmod Tab */}
      {activeTab === "chmod" && (
        <div className="flex flex-col gap-4">
          <div className="neo-panel overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b-[3px] border-[var(--border-main)] bg-[var(--bg-panel-muted)]">
                <tr>
                  <th className="px-4 py-3 font-bold">Scope</th>
                  <th className="px-4 py-3 font-bold">Read (4)</th>
                  <th className="px-4 py-3 font-bold">Write (2)</th>
                  <th className="px-4 py-3 font-bold">Execute (1)</th>
                  <th className="px-4 py-3 font-bold">Special bit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/10">
                {[
                  { label: "Owner (u)", r: "ownerR", w: "ownerW", x: "ownerX", sp: "setuid", spLabel: "setuid (4000)" },
                  { label: "Group (g)", r: "groupR", w: "groupW", x: "groupX", sp: "setgid", spLabel: "setgid (2000)" },
                  { label: "Public (o)", r: "otherR", w: "otherW", x: "otherX", sp: "sticky", spLabel: "sticky (1000)" },
                ].map((row) => (
                  <tr key={row.label}>
                    <td className="px-4 py-3 font-bold">{row.label}</td>
                    {(["r", "w", "x"] as const).map((bit) => {
                      const k = row[bit] as keyof ChmodState;
                      return (
                        <td key={k} className="px-4 py-3">
                          <label className="inline-flex cursor-pointer items-center gap-2">
                            <input
                              type="checkbox"
                              checked={chmodState[k]}
                              onChange={() => toggleChmod(k)}
                              className="h-4 w-4 accent-black dark:accent-yellow-300"
                            />
                            <span className="font-mono font-bold">{bit}</span>
                          </label>
                        </td>
                      );
                    })}
                    <td className="px-4 py-3">
                      <label className="inline-flex cursor-pointer items-center gap-2">
                        <input
                          type="checkbox"
                          checked={chmodState[row.sp as keyof ChmodState]}
                          onChange={() => toggleChmod(row.sp as keyof ChmodState)}
                          className="h-4 w-4 accent-black dark:accent-yellow-300"
                        />
                        <span className="font-mono text-xs">{row.spLabel}</span>
                      </label>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <label className="neo-panel flex flex-col gap-1 p-4">
              <span className="text-[11px] font-bold text-[var(--text-soft)]">Octal mode</span>
              <input
                type="text"
                value={octalInput}
                onChange={(e) => applyOctal(e.target.value)}
                maxLength={4}
                className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 py-1.5 font-mono text-lg font-black tabular-nums"
              />
            </label>
            <div className="neo-panel p-4">
              <div className="text-[11px] font-bold text-[var(--text-soft)]">Symbolic</div>
              <code className="mt-2 block font-mono text-lg font-black">{symbolicStr}</code>
            </div>
            <div className="neo-panel p-4">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-[var(--text-soft)]">chmod command</span>
                <CopyButton text={`chmod ${octalStr} target`} copiedKey={copiedKey} onCopy={copy} feedbackKey="chmod" className="px-2 py-0.5 text-[10px]" />
              </div>
              <code className="mt-2 block font-mono text-sm font-bold tabular-nums">
                chmod {octalStr} target
              </code>
            </div>
            <div className="neo-panel p-4">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-[var(--text-soft)]">Matching umask</span>
                <CopyButton text={`umask ${umaskValue}`} copiedKey={copiedKey} onCopy={copy} feedbackKey="umask" className="px-2 py-0.5 text-[10px]" />
              </div>
              <code className="mt-2 block font-mono text-sm font-bold tabular-nums">
                umask {umaskValue}
              </code>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {["0600", "0644", "0755", "0775", "1777", "4755", "2775"].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => applyOctal(preset)}
                className="neo-button bg-[var(--bg-panel)] px-3 py-1.5 font-mono text-xs font-bold tabular-nums"
              >
                {preset}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* BigInt Base Converter Tab */}
      {activeTab === "base" && (
        <div className="flex flex-col gap-4">
          <div className="neo-panel grid grid-cols-1 gap-4 p-4 sm:grid-cols-3">
            <label className="flex flex-col gap-1 text-xs font-bold sm:col-span-2">
              <span>Input value (arbitrary precision BigInt)</span>
              <input
                type="text"
                value={baseValue}
                onChange={(e) => setBaseValue(e.target.value)}
                placeholder="deadbeefcafe"
                className="border-[3px] border-[var(--border-main)] bg-[var(--bg-panel)] px-3 py-2 font-mono text-sm"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-bold">
              <span>Input base (2–36)</span>
              <select
                value={sourceBase}
                onChange={(e) => setSourceBase(Number(e.target.value))}
                className="border-[3px] border-[var(--border-main)] bg-[var(--bg-panel)] px-3 py-2 text-sm font-bold"
              >
                <option value={2}>Binary (2)</option>
                <option value={8}>Octal (8)</option>
                <option value={10}>Decimal (10)</option>
                <option value={16}>Hexadecimal (16)</option>
                <option value={32}>Base 32</option>
                <option value={36}>Base 36</option>
              </select>
            </label>
          </div>

          {!baseResult.ok ? (
            <div role="alert" className="border-[3px] border-[var(--border-main)] bg-rose-50 p-4 text-xs font-bold text-rose-900 dark:bg-rose-950/50 dark:text-rose-100">
              {baseResult.error}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3">
              {[
                { label: "Binary (base 2)", base: 2, prefix: "0b" },
                { label: "Octal (base 8)", base: 8, prefix: "0o" },
                { label: "Decimal (base 10)", base: 10, prefix: "" },
                { label: "Hexadecimal (base 16)", base: 16, prefix: "0x" },
              ].map((row) => {
                const formatted = baseResult.value.toString(row.base);
                return (
                  <div key={row.base} className="neo-panel flex flex-wrap items-center justify-between gap-2 p-4">
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-bold text-[var(--text-soft)]">{row.label}</div>
                      <code className="mt-1 block break-all font-mono text-sm font-bold tabular-nums">
                        {formatted}
                      </code>
                    </div>
                    <CopyButton
                      text={formatted}
                      copiedKey={copiedKey}
                      onCopy={copy}
                      feedbackKey={`base-${row.base}`}
                    />
                  </div>
                );
              })}

              <div className="neo-panel flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-[11px] font-bold text-[var(--text-soft)]">
                    <span>Custom base</span>
                    <input
                      type="number"
                      min={2}
                      max={36}
                      value={customTargetBase}
                      onChange={(e) =>
                        setCustomTargetBase(Math.max(2, Math.min(36, Number(e.target.value) || 2)))
                      }
                      aria-label="Custom target base"
                      className="w-16 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-1.5 py-0.5 font-mono text-xs text-[var(--text-main)] tabular-nums"
                    />
                  </div>
                  <code className="mt-1 block break-all font-mono text-sm font-bold tabular-nums">
                    {baseResult.value.toString(customTargetBase)}
                  </code>
                </div>
                <CopyButton
                  text={baseResult.value.toString(customTargetBase)}
                  copiedKey={copiedKey}
                  onCopy={copy}
                  feedbackKey="base-custom"
                />
              </div>
            </div>
          )}
        </div>
      )}
    </ToolPageShell>
  );
}

export default function SysadminCalculatorsClient() {
  return (
    <Suspense fallback={<div className="p-8 text-sm font-semibold">Loading Sysadmin Calculators...</div>}>
      <SysadminCalculatorsInner />
    </Suspense>
  );
}
