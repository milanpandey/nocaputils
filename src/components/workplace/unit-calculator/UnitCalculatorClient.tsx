"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
const noopSubscribe = () => () => {};
import ToolPageShell from "@/components/ToolPageShell";
import ToolIcon from "@/components/ui/ToolIcon";
import { useWebMCP } from "@/hooks/useWebMCP";
import {
  addDaysToDate,
  computeCagr,
  computeCompoundInterest,
  computeDateDiff,
  computeLoanEmi,
  convertUnit,
  formatIsoDate,
  formatNumberSmart,
  simplifyRatio,
  UNIT_CATEGORIES,
  type UnitCategory,
} from "./calcHelpers";

type TabId = "units" | "aspect" | "finance" | "dates";

const TABS: { id: TabId; label: string }[] = [
  { id: "units", label: "Unit converter" },
  { id: "aspect", label: "Aspect ratio & DPI" },
  { id: "finance", label: "Finance & VAT" },
  { id: "dates", label: "Dates & workdays" },
];

const HOW_IT_WORKS = [
  "Convert values bidirectionally across Length, Mass/Weight, Temperature, Digital Storage (SI KB–TB and IEC KiB–TiB), Speed, Area, Volume, and Time.",
  "Simplify any pixel resolution to its lowest aspect ratio, scale dimensions proportionally, and compute megapixels, PPI, and print sizes at 72, 150, and 300 DPI.",
  "Model Compound Interest with monthly contributions and a year-by-year schedule, Loan/EMI payments, CAGR, and Percentage / Margin / VAT-GST amounts.",
  "Count exact calendar days, weeks, and Mon–Fri business days between any two dates, or add/subtract N days from a start date.",
];

const FAQS = [
  {
    question: "What is the difference between KB/MB/GB and KiB/MiB/GiB?",
    answer:
      "SI units (KB, MB, GB) use powers of 1,000 (decimal). IEC binary units (KiB, MiB, GiB) use powers of 1,024, which explains why a 1 TB drive reports as ~931 GiB in an OS.",
  },
  {
    question: "How are business days counted?",
    answer:
      "The date difference counts weekdays (Monday through Friday) between the start and end dates, excluding Saturdays and Sundays. Public holidays vary by region and are not subtracted.",
  },
  {
    question: "Are my financial numbers stored or sent anywhere?",
    answer:
      "No. Every calculation runs purely in JavaScript inside your browser with zero tracking or network requests.",
  },
];

function isValidTab(v: string | null): v is TabId {
  return v === "units" || v === "aspect" || v === "finance" || v === "dates";
}

function currency(n: number): string {
  if (!Number.isFinite(n)) return "—";
  return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function UnitCalculatorClient() {
  const paramTab = useSyncExternalStore(
    noopSubscribe,
    () => new URLSearchParams(window.location.search).get("tab"),
    () => null
  );
  const [selectedTab, setSelectedTab] = useState<TabId | null>(null);
  const activeTab: TabId = selectedTab ?? (isValidTab(paramTab) ? paramTab : "units");

  // Units state
  const [unitCat, setUnitCat] = useState<UnitCategory>("storage");
  const [unitValue, setUnitValue] = useState(1);
  const [fromUnit, setFromUnit] = useState("tb");
  const [toUnit, setToUnit] = useState("gib");

  // Aspect & DPI state
  const [imgW, setImgW] = useState(3840);
  const [imgH, setImgH] = useState(2160);
  const [scaleTargetW, setScaleTargetW] = useState(1920);
  const [diagInches, setDiagInches] = useState(27);

  // Finance state
  const [principal, setPrincipal] = useState(10000);
  const [monthlyContrib, setMonthlyContrib] = useState(500);
  const [annualRate, setAnnualRate] = useState(7.5);
  const [years, setYears] = useState(10);
  const [loanPrincipal, setLoanPrincipal] = useState(250000);
  const [loanRate, setLoanRate] = useState(6.25);
  const [loanYears, setLoanYears] = useState(30);
  const [cagrStart, setCagrStart] = useState(10000);
  const [cagrEnd, setCagrEnd] = useState(25000);
  const [cagrYears, setCagrYears] = useState(5);
  const [taxBase, setTaxBase] = useState(120);
  const [taxRate, setTaxRate] = useState(18);
  const [marginCost, setMarginCost] = useState(60);
  const [marginPrice, setMarginPrice] = useState(100);

  // Dates state
  const todayIso = useMemo(() => formatIsoDate(new Date()), []);
  const [startDate, setStartDate] = useState(todayIso);
  const [endDate, setEndDate] = useState(() => addDaysToDate(todayIso, 30));
  const [addDaysBase, setAddDaysBase] = useState(todayIso);
  const [deltaDays, setDeltaDays] = useState(90);

  const [statusMessage, setStatusMessage] = useState("Ready — choose a calculator tab");

  const activeUnits = UNIT_CATEGORIES[unitCat].units;
  const convertedVal = useMemo(
    () => convertUnit(unitCat, unitValue, fromUnit, toUnit),
    [unitCat, unitValue, fromUnit, toUnit]
  );

  const ratio = useMemo(() => simplifyRatio(imgW, imgH), [imgW, imgH]);
  const scaledH = imgW > 0 ? Math.round((scaleTargetW * imgH) / imgW) : 0;
  const megapixels = (imgW * imgH) / 1e6;
  const ppi = diagInches > 0 ? Math.hypot(imgW, imgH) / diagInches : 0;

  const compound = useMemo(
    () => computeCompoundInterest(principal, monthlyContrib, annualRate, years),
    [principal, monthlyContrib, annualRate, years]
  );
  const emi = useMemo(
    () => computeLoanEmi(loanPrincipal, loanRate, loanYears),
    [loanPrincipal, loanRate, loanYears]
  );
  const cagrVal = useMemo(
    () => computeCagr(cagrStart, cagrEnd, cagrYears),
    [cagrStart, cagrEnd, cagrYears]
  );
  const taxAmount = (taxBase * taxRate) / 100;
  const marginPct = marginPrice > 0 ? ((marginPrice - marginCost) / marginPrice) * 100 : 0;
  const markupPct = marginCost > 0 ? ((marginPrice - marginCost) / marginCost) * 100 : 0;

  const dateDiff = useMemo(() => computeDateDiff(startDate, endDate), [startDate, endDate]);
  const shiftedDate = useMemo(
    () => addDaysToDate(addDaysBase, deltaDays),
    [addDaysBase, deltaDays]
  );

  const switchUnitCategory = (cat: UnitCategory) => {
    setUnitCat(cat);
    const list = UNIT_CATEGORIES[cat].units;
    setFromUnit(list[0].id);
    setToUnit(list[Math.min(1, list.length - 1)].id);
    setStatusMessage(`Switched unit converter to ${UNIT_CATEGORIES[cat].label}`);
  };

  const webMcpTools = useMemo(
    () => [
      {
        name: "convert_units",
        description: "Convert a numeric value between units in a category.",
        inputSchema: {
          type: "object",
          properties: {
            category: { type: "string" },
            value: { type: "number" },
            from: { type: "string" },
            to: { type: "string" },
          },
          required: ["category", "value", "from", "to"],
        },
        execute: (args: Record<string, unknown>) => {
          const cat = String(args.category ?? "length") as UnitCategory;
          if (!(cat in UNIT_CATEGORIES)) return "Invalid category.";
          const val = Number(args.value ?? 1);
          const f = String(args.from ?? UNIT_CATEGORIES[cat].units[0].id);
          const t = String(args.to ?? UNIT_CATEGORIES[cat].units[1].id);
          const res = convertUnit(cat, val, f, t);
          return `${val} ${f} = ${formatNumberSmart(res)} ${t}`;
        },
      },
    ],
    []
  );

  useWebMCP(webMcpTools);

  return (
    <ToolPageShell
      toolId="unit-calculator"
      statusText={statusMessage}
      toolState="ready"
      howItWorks={HOW_IT_WORKS}
      faqs={FAQS}
      actions={
        <button
          type="button"
          onClick={() => {
            setUnitCat("storage");
            setUnitValue(1);
            setFromUnit("tb");
            setToUnit("gib");
            setSelectedTab("units");
            setStatusMessage("Loaded 1 TB → GiB storage comparison example");
          }}
          className="neo-button inline-flex h-10 items-center gap-1.5 bg-[var(--color-accent)] px-3.5 text-xs font-bold text-[var(--color-accent-ink)]"
        >
          <ToolIcon name="Sparkles" size={14} />
          <span>Try sample</span>
        </button>
      }
    >
      {/* Tabs */}
      <div
        role="tablist"
        aria-label="Calculator modes"
        className="flex flex-wrap gap-2 border-b-[3px] border-[var(--border-main)] pb-3"
      >
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={activeTab === t.id}
            onClick={() => setSelectedTab(t.id)}
            className={`border-2 border-[var(--border-main)] px-4 py-2 text-xs font-bold sm:text-sm ${
              activeTab === t.id
                ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                : "bg-[var(--bg-panel)] text-[var(--text-main)] hover:bg-[var(--bg-panel-muted)]"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: UNITS */}
      {activeTab === "units" && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {(Object.keys(UNIT_CATEGORIES) as UnitCategory[]).map((cat) => (
              <button
                key={cat}
                type="button"
                aria-pressed={unitCat === cat}
                onClick={() => switchUnitCategory(cat)}
                className={`border-2 border-[var(--border-main)] px-3 py-1.5 text-xs font-bold ${
                  unitCat === cat
                    ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                    : "bg-[var(--bg-panel)] text-[var(--text-main)] hover:bg-[var(--bg-panel-muted)]"
                }`}
              >
                {UNIT_CATEGORIES[cat].label}
              </button>
            ))}
          </div>

          <div className="neo-panel grid grid-cols-1 gap-4 p-5 md:grid-cols-12 md:items-end">
            <label className="text-xs font-bold md:col-span-3">
              Value
              <input
                type="number"
                value={unitValue}
                onChange={(e) => setUnitValue(Number(e.target.value))}
                className="mt-1 h-11 w-full border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 font-mono text-base font-black tabular-nums"
              />
            </label>

            <label className="text-xs font-bold md:col-span-3">
              From
              <select
                value={fromUnit}
                onChange={(e) => setFromUnit(e.target.value)}
                className="mt-1 h-11 w-full border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 text-xs font-bold"
              >
                {activeUnits.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.label} ({u.symbol})
                  </option>
                ))}
              </select>
            </label>

            <div className="flex justify-center md:col-span-1">
              <button
                type="button"
                aria-label="Swap units"
                onClick={() => {
                  setFromUnit(toUnit);
                  setToUnit(fromUnit);
                }}
                className="inline-flex h-11 w-11 items-center justify-center border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] hover:bg-[var(--color-accent)]"
              >
                <ToolIcon name="RefreshCw" size={16} />
              </button>
            </div>

            <label className="text-xs font-bold md:col-span-3">
              To
              <select
                value={toUnit}
                onChange={(e) => setToUnit(e.target.value)}
                className="mt-1 h-11 w-full border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 text-xs font-bold"
              >
                {activeUnits.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.label} ({u.symbol})
                  </option>
                ))}
              </select>
            </label>

            <div className="border-[3px] border-[var(--border-main)] bg-[var(--color-accent)] p-3 text-[var(--color-accent-ink)] md:col-span-2">
              <p className="text-[10px] font-bold">Result</p>
              <p className="truncate font-mono text-lg font-black tabular-nums">
                {formatNumberSmart(convertedVal)}
              </p>
            </div>
          </div>

          {/* All equivalents grid */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {activeUnits.map((u) => (
              <div key={u.id} className="neo-panel px-3.5 py-2.5">
                <p className="text-[11px] font-bold text-[var(--text-soft)]">
                  {u.label} ({u.symbol})
                </p>
                <p className="mt-0.5 font-mono text-sm font-black tabular-nums text-[var(--text-main)]">
                  {formatNumberSmart(convertUnit(unitCat, unitValue, fromUnit, u.id))}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 2: ASPECT RATIO & DPI */}
      {activeTab === "aspect" && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="neo-panel space-y-4 p-5 lg:col-span-5">
            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs font-bold">
                Width (px)
                <input
                  type="number"
                  min={1}
                  value={imgW}
                  onChange={(e) => setImgW(Math.max(1, Number(e.target.value)))}
                  className="mt-1 h-10 w-full border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 font-mono text-sm font-bold tabular-nums"
                />
              </label>
              <label className="text-xs font-bold">
                Height (px)
                <input
                  type="number"
                  min={1}
                  value={imgH}
                  onChange={(e) => setImgH(Math.max(1, Number(e.target.value)))}
                  className="mt-1 h-10 w-full border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 font-mono text-sm font-bold tabular-nums"
                />
              </label>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {[
                { label: "1080p", w: 1920, h: 1080 },
                { label: "4K", w: 3840, h: 2160 },
                { label: "IG 4:5", w: 1080, h: 1350 },
                { label: "Square", w: 1200, h: 1200 },
                { label: "OG", w: 1200, h: 630 },
              ].map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => {
                    setImgW(p.w);
                    setImgH(p.h);
                  }}
                  className="border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] px-2.5 py-1 text-xs font-bold hover:bg-[var(--color-accent)]"
                >
                  {p.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3 border-t border-black/15 pt-4">
              <label className="text-xs font-bold">
                Scale to width (px)
                <input
                  type="number"
                  min={1}
                  value={scaleTargetW}
                  onChange={(e) => setScaleTargetW(Math.max(1, Number(e.target.value)))}
                  className="mt-1 h-10 w-full border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 font-mono text-sm font-bold tabular-nums"
                />
              </label>
              <label className="text-xs font-bold">
                Diagonal screen (in)
                <input
                  type="number"
                  min={1}
                  step={0.1}
                  value={diagInches}
                  onChange={(e) => setDiagInches(Math.max(0.1, Number(e.target.value)))}
                  className="mt-1 h-10 w-full border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 font-mono text-sm font-bold tabular-nums"
                />
              </label>
            </div>
          </div>

          <div className="neo-panel space-y-4 p-5 lg:col-span-7">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { label: "Aspect ratio", val: `${ratio.rw}:${ratio.rh}` },
                { label: "Scaled size", val: `${scaleTargetW}×${scaledH}` },
                { label: "Megapixels", val: `${megapixels.toFixed(2)} MP` },
                { label: "Screen PPI", val: `${ppi.toFixed(1)} PPI` },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] p-3"
                >
                  <p className="text-[11px] font-bold text-[var(--text-soft)]">{stat.label}</p>
                  <p className="mt-1 font-mono text-lg font-black tabular-nums text-[var(--text-main)]">
                    {stat.val}
                  </p>
                </div>
              ))}
            </div>

            <div className="brutal-index overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] font-bold">
                  <tr>
                    <th className="px-3 py-2">Density</th>
                    <th className="px-3 py-2">Print size (inches)</th>
                    <th className="px-3 py-2">Print size (mm)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/15 font-mono tabular-nums">
                  {[72, 150, 300].map((dpi) => {
                    const wi = imgW / dpi;
                    const hi = imgH / dpi;
                    return (
                      <tr key={dpi}>
                        <td className="px-3 py-2 font-bold">{dpi} DPI</td>
                        <td className="px-3 py-2">
                          {wi.toFixed(2)} × {hi.toFixed(2)} in
                        </td>
                        <td className="px-3 py-2">
                          {(wi * 25.4).toFixed(1)} × {(hi * 25.4).toFixed(1)} mm
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: FINANCE & VAT */}
      {activeTab === "finance" && (
        <div className="space-y-5">
          {/* Compound Interest */}
          <div className="neo-panel p-5">
            <h2 className="text-base font-black text-[var(--text-main)]">
              Compound interest (with monthly contributions)
            </h2>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <label className="text-xs font-bold">
                Initial principal
                <input
                  type="number"
                  value={principal}
                  onChange={(e) => setPrincipal(Number(e.target.value))}
                  className="mt-1 h-10 w-full border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 font-mono text-sm font-bold tabular-nums"
                />
              </label>
              <label className="text-xs font-bold">
                Monthly deposit
                <input
                  type="number"
                  value={monthlyContrib}
                  onChange={(e) => setMonthlyContrib(Number(e.target.value))}
                  className="mt-1 h-10 w-full border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 font-mono text-sm font-bold tabular-nums"
                />
              </label>
              <label className="text-xs font-bold">
                Annual rate (%)
                <input
                  type="number"
                  step={0.1}
                  value={annualRate}
                  onChange={(e) => setAnnualRate(Number(e.target.value))}
                  className="mt-1 h-10 w-full border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 font-mono text-sm font-bold tabular-nums"
                />
              </label>
              <label className="text-xs font-bold">
                Years
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={years}
                  onChange={(e) => setYears(Number(e.target.value))}
                  className="mt-1 h-10 w-full border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 font-mono text-sm font-bold tabular-nums"
                />
              </label>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="border-2 border-[var(--border-main)] bg-[var(--color-accent)] p-3 text-[var(--color-accent-ink)]">
                <p className="text-[11px] font-bold">Final balance</p>
                <p className="font-mono text-xl font-black tabular-nums">
                  {currency(compound.finalBalance)}
                </p>
              </div>
              <div className="border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] p-3">
                <p className="text-[11px] font-bold text-[var(--text-soft)]">Total contributed</p>
                <p className="font-mono text-xl font-black tabular-nums text-[var(--text-main)]">
                  {currency(compound.totalInvested)}
                </p>
              </div>
              <div className="border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] p-3">
                <p className="text-[11px] font-bold text-[var(--text-soft)]">Total interest</p>
                <p className="font-mono text-xl font-black tabular-nums text-[#15803d]">
                  {currency(compound.totalInterest)}
                </p>
              </div>
            </div>

            <div className="brutal-index mt-4 max-h-60 overflow-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 border-b-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] font-bold">
                  <tr>
                    <th className="px-3 py-2">Year</th>
                    <th className="px-3 py-2">Invested</th>
                    <th className="px-3 py-2">Interest</th>
                    <th className="px-3 py-2">Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/15 font-mono tabular-nums">
                  {compound.rows.map((r) => (
                    <tr key={r.year}>
                      <td className="px-3 py-1.5 font-bold">{r.year}</td>
                      <td className="px-3 py-1.5">{currency(r.invested)}</td>
                      <td className="px-3 py-1.5">{currency(r.interest)}</td>
                      <td className="px-3 py-1.5 font-bold">{currency(r.balance)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            {/* Loan / EMI */}
            <div className="neo-panel space-y-3 p-5">
              <h2 className="text-sm font-black">Loan / EMI calculator</h2>
              <label className="block text-xs font-bold">
                Loan amount
                <input
                  type="number"
                  value={loanPrincipal}
                  onChange={(e) => setLoanPrincipal(Number(e.target.value))}
                  className="mt-1 h-9 w-full border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2 font-mono text-xs font-bold tabular-nums"
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs font-bold">
                  Rate (%)
                  <input
                    type="number"
                    step={0.05}
                    value={loanRate}
                    onChange={(e) => setLoanRate(Number(e.target.value))}
                    className="mt-1 h-9 w-full border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2 font-mono text-xs font-bold tabular-nums"
                  />
                </label>
                <label className="text-xs font-bold">
                  Years
                  <input
                    type="number"
                    min={1}
                    value={loanYears}
                    onChange={(e) => setLoanYears(Number(e.target.value))}
                    className="mt-1 h-9 w-full border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2 font-mono text-xs font-bold tabular-nums"
                  />
                </label>
              </div>
              <div className="space-y-1 border-t border-black/15 pt-3 font-mono text-xs tabular-nums">
                <p>
                  Monthly EMI: <strong className="text-sm">{currency(emi.emi)}</strong>
                </p>
                <p>Total interest: {currency(emi.totalInterest)}</p>
                <p>Total paid ({emi.months} mo): {currency(emi.totalPaid)}</p>
              </div>
            </div>

            {/* CAGR */}
            <div className="neo-panel space-y-3 p-5">
              <h2 className="text-sm font-black">CAGR calculator</h2>
              <label className="block text-xs font-bold">
                Start value
                <input
                  type="number"
                  value={cagrStart}
                  onChange={(e) => setCagrStart(Number(e.target.value))}
                  className="mt-1 h-9 w-full border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2 font-mono text-xs font-bold tabular-nums"
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs font-bold">
                  End value
                  <input
                    type="number"
                    value={cagrEnd}
                    onChange={(e) => setCagrEnd(Number(e.target.value))}
                    className="mt-1 h-9 w-full border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2 font-mono text-xs font-bold tabular-nums"
                  />
                </label>
                <label className="text-xs font-bold">
                  Years
                  <input
                    type="number"
                    min={0.5}
                    step={0.5}
                    value={cagrYears}
                    onChange={(e) => setCagrYears(Number(e.target.value))}
                    className="mt-1 h-9 w-full border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2 font-mono text-xs font-bold tabular-nums"
                  />
                </label>
              </div>
              <div className="border-t border-black/15 pt-3">
                <p className="text-[11px] font-bold text-[var(--text-soft)]">Compound annual growth</p>
                <p className="font-mono text-2xl font-black tabular-nums">{cagrVal.toFixed(2)}%</p>
              </div>
            </div>

            {/* Margin & VAT/GST */}
            <div className="neo-panel space-y-3 p-5">
              <h2 className="text-sm font-black">Margin & VAT / GST</h2>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs font-bold">
                  Cost
                  <input
                    type="number"
                    value={marginCost}
                    onChange={(e) => setMarginCost(Number(e.target.value))}
                    className="mt-1 h-9 w-full border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2 font-mono text-xs font-bold tabular-nums"
                  />
                </label>
                <label className="text-xs font-bold">
                  Price
                  <input
                    type="number"
                    value={marginPrice}
                    onChange={(e) => setMarginPrice(Number(e.target.value))}
                    className="mt-1 h-9 w-full border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2 font-mono text-xs font-bold tabular-nums"
                  />
                </label>
              </div>
              <p className="font-mono text-xs tabular-nums">
                Margin: <strong>{marginPct.toFixed(2)}%</strong> · Markup:{" "}
                <strong>{markupPct.toFixed(2)}%</strong>
              </p>

              <div className="grid grid-cols-2 gap-2 border-t border-black/15 pt-3">
                <label className="text-xs font-bold">
                  Net amount
                  <input
                    type="number"
                    value={taxBase}
                    onChange={(e) => setTaxBase(Number(e.target.value))}
                    className="mt-1 h-9 w-full border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2 font-mono text-xs font-bold tabular-nums"
                  />
                </label>
                <label className="text-xs font-bold">
                  VAT / GST (%)
                  <input
                    type="number"
                    value={taxRate}
                    onChange={(e) => setTaxRate(Number(e.target.value))}
                    className="mt-1 h-9 w-full border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2 font-mono text-xs font-bold tabular-nums"
                  />
                </label>
              </div>
              <p className="font-mono text-xs tabular-nums">
                Tax: <strong>{currency(taxAmount)}</strong> · Gross:{" "}
                <strong>{currency(taxBase + taxAmount)}</strong>
              </p>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: DATES & WORKDAYS */}
      {activeTab === "dates" && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="neo-panel space-y-4 p-5">
            <h2 className="text-base font-black text-[var(--text-main)]">
              Calendar & business days between dates
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="text-xs font-bold">
                Start date
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="mt-1 h-10 w-full border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 font-mono text-xs font-bold"
                />
              </label>
              <label className="text-xs font-bold">
                End date
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="mt-1 h-10 w-full border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 font-mono text-xs font-bold"
                />
              </label>
            </div>
            {dateDiff && (
              <div className="grid grid-cols-3 gap-2">
                <div className="border-2 border-[var(--border-main)] bg-[var(--color-accent)] p-3 text-[var(--color-accent-ink)]">
                  <p className="text-[11px] font-bold">Calendar days</p>
                  <p className="font-mono text-2xl font-black tabular-nums">
                    {dateDiff.totalDays}
                  </p>
                </div>
                <div className="border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] p-3">
                  <p className="text-[11px] font-bold text-[var(--text-soft)]">Weeks + days</p>
                  <p className="font-mono text-lg font-black tabular-nums">
                    {dateDiff.weeks}w {dateDiff.remDays}d
                  </p>
                </div>
                <div className="border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] p-3">
                  <p className="text-[11px] font-bold text-[var(--text-soft)]">Mon–Fri days</p>
                  <p className="font-mono text-2xl font-black tabular-nums">
                    {dateDiff.businessDays}
                  </p>
                </div>
              </div>
            )}
          </div>

          <div className="neo-panel space-y-4 p-5">
            <h2 className="text-base font-black text-[var(--text-main)]">
              Add or subtract N days
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="text-xs font-bold">
                Base date
                <input
                  type="date"
                  value={addDaysBase}
                  onChange={(e) => setAddDaysBase(e.target.value)}
                  className="mt-1 h-10 w-full border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 font-mono text-xs font-bold"
                />
              </label>
              <label className="text-xs font-bold">
                Days (negative to subtract)
                <input
                  type="number"
                  value={deltaDays}
                  onChange={(e) => setDeltaDays(Number(e.target.value))}
                  className="mt-1 h-10 w-full border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 font-mono text-sm font-bold tabular-nums"
                />
              </label>
            </div>
            <div className="border-[3px] border-[var(--border-main)] bg-[var(--color-accent)] p-4 text-[var(--color-accent-ink)]">
              <p className="text-xs font-bold">Resulting date</p>
              <p className="mt-1 font-mono text-3xl font-black tabular-nums">
                {shiftedDate || "—"}
              </p>
            </div>
          </div>
        </div>
      )}
    </ToolPageShell>
  );
}
