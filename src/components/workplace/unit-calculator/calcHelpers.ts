// ─── Pure Offline Unit, Aspect/DPI, Finance & Business-Date Calculators ──────

export type UnitCategory =
  | "length"
  | "mass"
  | "temperature"
  | "storage"
  | "speed"
  | "area"
  | "volume"
  | "time";

export interface UnitDef {
  id: string;
  label: string;
  symbol: string;
  factor: number; // relative to category base unit (ignored for temperature)
}

export const UNIT_CATEGORIES: Record<
  UnitCategory,
  { label: string; baseNote: string; units: UnitDef[] }
> = {
  length: {
    label: "Length",
    baseNote: "meters",
    units: [
      { id: "mm", label: "Millimeters", symbol: "mm", factor: 0.001 },
      { id: "cm", label: "Centimeters", symbol: "cm", factor: 0.01 },
      { id: "m", label: "Meters", symbol: "m", factor: 1 },
      { id: "km", label: "Kilometers", symbol: "km", factor: 1000 },
      { id: "in", label: "Inches", symbol: "in", factor: 0.0254 },
      { id: "ft", label: "Feet", symbol: "ft", factor: 0.3048 },
      { id: "yd", label: "Yards", symbol: "yd", factor: 0.9144 },
      { id: "mi", label: "Miles", symbol: "mi", factor: 1609.344 },
      { id: "nmi", label: "Nautical miles", symbol: "nmi", factor: 1852 },
    ],
  },
  mass: {
    label: "Mass / Weight",
    baseNote: "kilograms",
    units: [
      { id: "mg", label: "Milligrams", symbol: "mg", factor: 0.000001 },
      { id: "g", label: "Grams", symbol: "g", factor: 0.001 },
      { id: "kg", label: "Kilograms", symbol: "kg", factor: 1 },
      { id: "t", label: "Metric tonnes", symbol: "t", factor: 1000 },
      { id: "oz", label: "Ounces", symbol: "oz", factor: 0.028349523125 },
      { id: "lb", label: "Pounds", symbol: "lb", factor: 0.45359237 },
      { id: "st", label: "Stone", symbol: "st", factor: 6.35029318 },
    ],
  },
  temperature: {
    label: "Temperature",
    baseNote: "Kelvin",
    units: [
      { id: "c", label: "Celsius", symbol: "°C", factor: 1 },
      { id: "f", label: "Fahrenheit", symbol: "°F", factor: 1 },
      { id: "k", label: "Kelvin", symbol: "K", factor: 1 },
    ],
  },
  storage: {
    label: "Digital Storage",
    baseNote: "bytes",
    units: [
      { id: "b", label: "Bytes", symbol: "B", factor: 1 },
      { id: "kb", label: "Kilobytes (SI 10³)", symbol: "KB", factor: 1e3 },
      { id: "kib", label: "Kibibytes (IEC 2¹⁰)", symbol: "KiB", factor: 1024 },
      { id: "mb", label: "Megabytes (SI 10⁶)", symbol: "MB", factor: 1e6 },
      { id: "mib", label: "Mebibytes (IEC 2²⁰)", symbol: "MiB", factor: 1024 ** 2 },
      { id: "gb", label: "Gigabytes (SI 10⁹)", symbol: "GB", factor: 1e9 },
      { id: "gib", label: "Gibibytes (IEC 2³⁰)", symbol: "GiB", factor: 1024 ** 3 },
      { id: "tb", label: "Terabytes (SI 10¹²)", symbol: "TB", factor: 1e12 },
      { id: "tib", label: "Tebibytes (IEC 2⁴⁰)", symbol: "TiB", factor: 1024 ** 4 },
    ],
  },
  speed: {
    label: "Speed",
    baseNote: "m/s",
    units: [
      { id: "ms", label: "Meters / second", symbol: "m/s", factor: 1 },
      { id: "kmh", label: "Kilometers / hour", symbol: "km/h", factor: 1 / 3.6 },
      { id: "mph", label: "Miles / hour", symbol: "mph", factor: 0.44704 },
      { id: "kn", label: "Knots", symbol: "kn", factor: 0.5144444444 },
      { id: "fts", label: "Feet / second", symbol: "ft/s", factor: 0.3048 },
    ],
  },
  area: {
    label: "Area",
    baseNote: "m²",
    units: [
      { id: "cm2", label: "Square cm", symbol: "cm²", factor: 0.0001 },
      { id: "m2", label: "Square meters", symbol: "m²", factor: 1 },
      { id: "km2", label: "Square km", symbol: "km²", factor: 1e6 },
      { id: "ha", label: "Hectares", symbol: "ha", factor: 10000 },
      { id: "in2", label: "Square inches", symbol: "in²", factor: 0.00064516 },
      { id: "ft2", label: "Square feet", symbol: "ft²", factor: 0.09290304 },
      { id: "acre", label: "Acres", symbol: "ac", factor: 4046.8564224 },
    ],
  },
  volume: {
    label: "Volume",
    baseNote: "liters",
    units: [
      { id: "ml", label: "Milliliters", symbol: "mL", factor: 0.001 },
      { id: "l", label: "Liters", symbol: "L", factor: 1 },
      { id: "m3", label: "Cubic meters", symbol: "m³", factor: 1000 },
      { id: "tsp", label: "US Teaspoons", symbol: "tsp", factor: 0.00492892159375 },
      { id: "tbsp", label: "US Tablespoons", symbol: "tbsp", factor: 0.01478676478125 },
      { id: "cup", label: "US Cups", symbol: "cup", factor: 0.2365882365 },
      { id: "floz", label: "US Fluid oz", symbol: "fl oz", factor: 0.0295735295625 },
      { id: "gal", label: "US Gallons", symbol: "gal", factor: 3.785411784 },
    ],
  },
  time: {
    label: "Time",
    baseNote: "seconds",
    units: [
      { id: "ms", label: "Milliseconds", symbol: "ms", factor: 0.001 },
      { id: "s", label: "Seconds", symbol: "s", factor: 1 },
      { id: "min", label: "Minutes", symbol: "min", factor: 60 },
      { id: "hr", label: "Hours", symbol: "h", factor: 3600 },
      { id: "day", label: "Days", symbol: "d", factor: 86400 },
      { id: "wk", label: "Weeks", symbol: "wk", factor: 604800 },
      { id: "yr", label: "Years (365d)", symbol: "yr", factor: 31536000 },
    ],
  },
};

export function convertUnit(
  category: UnitCategory,
  value: number,
  fromId: string,
  toId: string
): number {
  if (!Number.isFinite(value)) return 0;
  if (category === "temperature") {
    let kelvin = value;
    if (fromId === "c") kelvin = value + 273.15;
    else if (fromId === "f") kelvin = ((value - 32) * 5) / 9 + 273.15;
    if (toId === "c") return kelvin - 273.15;
    if (toId === "f") return ((kelvin - 273.15) * 9) / 5 + 32;
    return kelvin;
  }
  const units = UNIT_CATEGORIES[category].units;
  const from = units.find((u) => u.id === fromId) ?? units[0];
  const to = units.find((u) => u.id === toId) ?? units[0];
  return (value * from.factor) / to.factor;
}

export function formatNumberSmart(n: number): string {
  if (!Number.isFinite(n)) return "—";
  if (Math.abs(n) === 0) return "0";
  if (Math.abs(n) >= 1e9 || Math.abs(n) < 1e-5) return n.toExponential(4);
  return Number(n.toFixed(6)).toLocaleString(undefined, {
    maximumFractionDigits: 6,
  });
}

// ── Aspect Ratio & DPI Math ───────────────────────────────────────────────────

export function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

export function simplifyRatio(w: number, h: number): { rw: number; rh: number } {
  const g = gcd(w, h);
  return { rw: Math.round(w) / g, rh: Math.round(h) / g };
}

// ── Finance Math ──────────────────────────────────────────────────────────────

export interface CompoundRow {
  year: number;
  invested: number;
  interest: number;
  balance: number;
}

export function computeCompoundInterest(
  principal: number,
  monthlyContribution: number,
  annualRatePct: number,
  years: number,
  compoundsPerYear = 12
): { finalBalance: number; totalInvested: number; totalInterest: number; rows: CompoundRow[] } {
  const safeYears = Math.max(1, Math.min(60, Math.round(years)));
  const r = annualRatePct / 100;
  const monthlyRate = Math.pow(1 + r / compoundsPerYear, compoundsPerYear / 12) - 1;

  let balance = principal;
  let invested = principal;
  const rows: CompoundRow[] = [];

  for (let y = 1; y <= safeYears; y++) {
    for (let m = 0; m < 12; m++) {
      balance = balance * (1 + monthlyRate) + monthlyContribution;
      invested += monthlyContribution;
    }
    rows.push({
      year: y,
      invested,
      interest: balance - invested,
      balance,
    });
  }

  return {
    finalBalance: balance,
    totalInvested: invested,
    totalInterest: balance - invested,
    rows,
  };
}

export function computeLoanEmi(principal: number, annualRatePct: number, years: number) {
  const months = Math.max(1, Math.round(years * 12));
  const r = annualRatePct / 100 / 12;
  if (r === 0) {
    const emi = principal / months;
    return { emi, totalPaid: principal, totalInterest: 0, months };
  }
  const factor = Math.pow(1 + r, months);
  const emi = (principal * r * factor) / (factor - 1);
  const totalPaid = emi * months;
  return { emi, totalPaid, totalInterest: totalPaid - principal, months };
}

export function computeCagr(startVal: number, endVal: number, years: number): number {
  if (startVal <= 0 || endVal <= 0 || years <= 0) return 0;
  return (Math.pow(endVal / startVal, 1 / years) - 1) * 100;
}

// ── Dates & Business Days Math ────────────────────────────────────────────────

export function parseLocalDate(iso: string): Date | null {
  const parts = iso.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  return new Date(parts[0], parts[1] - 1, parts[2]);
}

export function formatIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function computeDateDiff(startIso: string, endIso: string) {
  const a = parseLocalDate(startIso);
  const b = parseLocalDate(endIso);
  if (!a || !b) return null;

  const sign = b >= a ? 1 : -1;
  const start = sign === 1 ? a : b;
  const end = sign === 1 ? b : a;

  const msPerDay = 86_400_000;
  const totalDays = Math.round((end.getTime() - start.getTime()) / msPerDay);

  let businessDays = 0;
  const cur = new Date(start.getTime());
  while (cur < end) {
    const dow = cur.getDay();
    if (dow !== 0 && dow !== 6) businessDays++;
    cur.setDate(cur.getDate() + 1);
  }

  return {
    totalDays: totalDays * sign,
    absDays: totalDays,
    weeks: Math.floor(totalDays / 7),
    remDays: totalDays % 7,
    businessDays: businessDays * sign,
  };
}

export function addDaysToDate(startIso: string, deltaDays: number): string {
  const d = parseLocalDate(startIso);
  if (!d) return "";
  d.setDate(d.getDate() + Math.round(deltaDays));
  return formatIsoDate(d);
}
