export type SysadminTab = "timestamp" | "cidr" | "chmod" | "base";

// ─── Timestamp Helpers ───────────────────────────────────────────────────────
export const TIMEZONE_LIST = [
  { id: "UTC", label: "UTC", zone: "UTC" },
  { id: "local", label: "Local", zone: undefined },
  { id: "ny", label: "New York", zone: "America/New_York" },
  { id: "la", label: "Los Angeles", zone: "America/Los_Angeles" },
  { id: "london", label: "London", zone: "Europe/London" },
  { id: "berlin", label: "Berlin", zone: "Europe/Berlin" },
  { id: "kolkata", label: "Kolkata", zone: "Asia/Kolkata" },
  { id: "tokyo", label: "Tokyo", zone: "Asia/Tokyo" },
  { id: "sydney", label: "Sydney", zone: "Australia/Sydney" },
];

export type EpochUnit = "seconds" | "milliseconds" | "microseconds" | "nanoseconds";

export function detectEpochMs(raw: string): { date: Date; unit: EpochUnit; seconds: number } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
    const absDigits = trimmed.replace(/[^0-9]/g, "").split(".")[0].length;
    const num = Number(trimmed);
    if (!Number.isFinite(num)) return null;
    if (absDigits >= 19) return { date: new Date(num / 1e6), unit: "nanoseconds", seconds: Math.floor(num / 1e9) };
    if (absDigits >= 16) return { date: new Date(num / 1e3), unit: "microseconds", seconds: Math.floor(num / 1e6) };
    if (absDigits >= 12) return { date: new Date(num), unit: "milliseconds", seconds: Math.floor(num / 1e3) };
    return { date: new Date(num * 1000), unit: "seconds", seconds: Math.floor(num) };
  }
  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) return null;
  return { date: new Date(parsed), unit: "milliseconds", seconds: Math.floor(parsed / 1000) };
}

export function formatRelativeTime(targetMs: number, nowMs: number): string {
  const diffSec = Math.round((targetMs - nowMs) / 1000);
  const abs = Math.abs(diffSec);
  const suffix = diffSec >= 0 ? "from now" : "ago";
  if (abs < 5) return "just now";
  if (abs < 60) return `${abs}s ${suffix}`;
  if (abs < 3600) return `${Math.floor(abs / 60)}m ${suffix}`;
  if (abs < 86400) return `${Math.floor(abs / 3600)}h ${suffix}`;
  if (abs < 86400 * 365) return `${Math.floor(abs / 86400)}d ${suffix}`;
  return `${(abs / (86400 * 365)).toFixed(1)}y ${suffix}`;
}

export function formatInZone(date: Date, timeZone?: string): string {
  if (Number.isNaN(date.getTime())) return "Invalid date";
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
      timeZoneName: "short",
    }).format(date);
  } catch {
    return date.toISOString();
  }
}

// ─── IPv4 CIDR Helpers ───────────────────────────────────────────────────────
export interface CidrResult {
  input: string;
  prefix: number;
  network: string;
  broadcast: string;
  firstHost: string;
  lastHost: string;
  netmask: string;
  wildcard: string;
  binaryMask: string;
  totalAddresses: number;
  usableHosts: number;
  networkInt: number;
}

function ipToUint32(ip: string): number | null {
  const parts = ip.trim().split(".");
  if (parts.length !== 4) return null;
  let result = 0;
  for (const part of parts) {
    if (!/^\d+$/.test(part)) return null;
    const n = parseInt(part, 10);
    if (n < 0 || n > 255) return null;
    result = (result * 256 + n) >>> 0;
  }
  return result >>> 0;
}

function uint32ToIp(n: number): string {
  return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join(".");
}

function uint32ToBinary(n: number): string {
  return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]
    .map((o) => o.toString(2).padStart(8, "0"))
    .join(".");
}

export function calculateIpv4Cidr(raw: string): CidrResult | null {
  const [ipPart, prefixPart] = raw.trim().split("/");
  if (!ipPart) return null;
  const ipInt = ipToUint32(ipPart);
  if (ipInt === null) return null;
  const prefix = prefixPart === undefined ? 32 : parseInt(prefixPart, 10);
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > 32) return null;

  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  const wildcard = (~mask) >>> 0;
  const networkInt = (ipInt & mask) >>> 0;
  const broadcastInt = (networkInt | wildcard) >>> 0;
  const totalAddresses = Math.pow(2, 32 - prefix);
  const usableHosts = prefix >= 31 ? totalAddresses : Math.max(0, totalAddresses - 2);
  const firstHostInt = prefix >= 31 ? networkInt : (networkInt + 1) >>> 0;
  const lastHostInt = prefix >= 31 ? broadcastInt : (broadcastInt - 1) >>> 0;

  return {
    input: `${uint32ToIp(ipInt)}/${prefix}`,
    prefix,
    network: uint32ToIp(networkInt),
    broadcast: uint32ToIp(broadcastInt),
    firstHost: uint32ToIp(firstHostInt),
    lastHost: uint32ToIp(lastHostInt),
    netmask: uint32ToIp(mask),
    wildcard: uint32ToIp(wildcard),
    binaryMask: uint32ToBinary(mask),
    totalAddresses,
    usableHosts,
    networkInt,
  };
}

export function splitIpv4Subnet(cidr: CidrResult, targetPrefix: number): string[] {
  if (targetPrefix <= cidr.prefix || targetPrefix > 32) return [];
  const count = Math.pow(2, targetPrefix - cidr.prefix);
  const cap = Math.min(count, 64);
  const step = Math.pow(2, 32 - targetPrefix);
  const list: string[] = [];
  for (let i = 0; i < cap; i++) {
    list.push(`${uint32ToIp((cidr.networkInt + i * step) >>> 0)}/${targetPrefix}`);
  }
  return list;
}

// ─── IPv6 Expand / Compress Helpers ──────────────────────────────────────────
export function expandIpv6(raw: string): string {
  const input = raw.trim().toLowerCase();
  if (!input) return "";
  if ((input.match(/::/g) ?? []).length > 1) throw new Error("IPv6 can contain only one '::'.");
  const halves = input.split("::");
  const left = halves[0] ? halves[0].split(":") : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - (left.length + right.length);
  if (halves.length === 1 && left.length !== 8) throw new Error("Expected 8 hextets.");
  if (halves.length === 2 && missing < 0) throw new Error("Too many hextets.");
  const full = [...left, ...Array.from({ length: Math.max(0, missing) }, () => "0"), ...right];
  for (const group of full) {
    if (!/^[0-9a-f]{1,4}$/.test(group)) throw new Error(`Invalid hextet "${group}".`);
  }
  return full.map((g) => g.padStart(4, "0")).join(":");
}

export function compressIpv6(raw: string): string {
  const expanded = expandIpv6(raw);
  const groups = expanded.split(":").map((g) => g.replace(/^0+/, "") || "0");
  let bestStart = -1;
  let bestLen = 0;
  let curStart = -1;
  let curLen = 0;
  for (let i = 0; i < groups.length; i++) {
    if (groups[i] === "0") {
      if (curStart === -1) curStart = i;
      curLen++;
      if (curLen > bestLen) {
        bestStart = curStart;
        bestLen = curLen;
      }
    } else {
      curStart = -1;
      curLen = 0;
    }
  }
  if (bestLen < 2) return groups.join(":");
  const left = groups.slice(0, bestStart).join(":");
  const right = groups.slice(bestStart + bestLen).join(":");
  return `${left}::${right}`;
}

// ─── chmod Helpers ───────────────────────────────────────────────────────────
export interface ChmodState {
  setuid: boolean;
  setgid: boolean;
  sticky: boolean;
  ownerR: boolean;
  ownerW: boolean;
  ownerX: boolean;
  groupR: boolean;
  groupW: boolean;
  groupX: boolean;
  otherR: boolean;
  otherW: boolean;
  otherX: boolean;
}

export function chmodToOctal(s: ChmodState): string {
  const sp = (s.setuid ? 4 : 0) + (s.setgid ? 2 : 0) + (s.sticky ? 1 : 0);
  const o = (s.ownerR ? 4 : 0) + (s.ownerW ? 2 : 0) + (s.ownerX ? 1 : 0);
  const g = (s.groupR ? 4 : 0) + (s.groupW ? 2 : 0) + (s.groupX ? 1 : 0);
  const p = (s.otherR ? 4 : 0) + (s.otherW ? 2 : 0) + (s.otherX ? 1 : 0);
  return `${sp}${o}${g}${p}`;
}

export function chmodToSymbolic(s: ChmodState): string {
  const oX = s.setuid ? (s.ownerX ? "s" : "S") : s.ownerX ? "x" : "-";
  const gX = s.setgid ? (s.groupX ? "s" : "S") : s.groupX ? "x" : "-";
  const pX = s.sticky ? (s.otherX ? "t" : "T") : s.otherX ? "x" : "-";
  return `-${s.ownerR ? "r" : "-"}${s.ownerW ? "w" : "-"}${oX}${s.groupR ? "r" : "-"}${s.groupW ? "w" : "-"}${gX}${s.otherR ? "r" : "-"}${s.otherW ? "w" : "-"}${pX}`;
}

export function octalToChmod(raw: string): ChmodState | null {
  const clean = raw.trim();
  if (!/^[0-7]{3,4}$/.test(clean)) return null;
  const padded = clean.length === 3 ? `0${clean}` : clean;
  const sp = parseInt(padded[0], 10);
  const o = parseInt(padded[1], 10);
  const g = parseInt(padded[2], 10);
  const p = parseInt(padded[3], 10);
  return {
    setuid: Boolean(sp & 4),
    setgid: Boolean(sp & 2),
    sticky: Boolean(sp & 1),
    ownerR: Boolean(o & 4),
    ownerW: Boolean(o & 2),
    ownerX: Boolean(o & 1),
    groupR: Boolean(g & 4),
    groupW: Boolean(g & 2),
    groupX: Boolean(g & 1),
    otherR: Boolean(p & 4),
    otherW: Boolean(p & 2),
    otherX: Boolean(p & 1),
  };
}

// ─── BigInt Base Converter ───────────────────────────────────────────────────
const DIGITS = "0123456789abcdefghijklmnopqrstuvwxyz";

export function parseBigIntInBase(raw: string, base: number): bigint {
  if (base < 2 || base > 36) throw new Error("Base must be between 2 and 36.");
  let s = raw.trim().toLowerCase().replace(/[\s_]/g, "");
  if (!s) throw new Error("Enter a value to convert.");
  let neg = false;
  if (s.startsWith("-")) {
    neg = true;
    s = s.slice(1);
  } else if (s.startsWith("+")) {
    s = s.slice(1);
  }
  if (base === 16 && s.startsWith("0x")) s = s.slice(2);
  if (base === 2 && s.startsWith("0b")) s = s.slice(2);
  if (base === 8 && s.startsWith("0o")) s = s.slice(2);
  if (!s) throw new Error("No digits found.");

  const b = BigInt(base);
  let acc = BigInt(0);
  for (const ch of s) {
    const val = DIGITS.indexOf(ch);
    if (val === -1 || val >= base) {
      throw new Error(`Invalid digit "${ch}" for base ${base}.`);
    }
    acc = acc * b + BigInt(val);
  }
  return neg ? -acc : acc;
}
