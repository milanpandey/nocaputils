"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import QRCode from "qrcode";
import ToolPageShell from "@/components/ToolPageShell";
import ToolIcon from "@/components/ui/ToolIcon";
import { triggerBlobDownload } from "@/lib/download";
import { useWebMCP } from "@/hooks/useWebMCP";
import { PASSPHRASE_WORDS } from "./wordList";

type KeygenTab = "password" | "ssh" | "totp";
type SecretMode = "password" | "passphrase" | "pin" | "apikey";
type ApiKeyEncoding = "hex" | "base64" | "base64url";
type SshAlgo = "Ed25519" | "RSA-2048" | "RSA-4096" | "ECDSA-P256" | "ECDSA-P384";
type TotpAlgo = "SHA-1" | "SHA-256";

function secureRandomInt(max: number): number {
  const limit = Math.floor(0x1_0000_0000 / max) * max;
  const buf = new Uint32Array(1);
  let val = 0;
  do {
    crypto.getRandomValues(buf);
    val = buf[0];
  } while (val >= limit);
  return val % max;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function base64ToBytes(b64: string): Uint8Array {
  const cleaned = b64.replace(/-/g, "+").replace(/_/g, "/");
  const padded = cleaned + "=".repeat((4 - (cleaned.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function wrapPem(label: string, der: ArrayBuffer): string {
  const b64 = bytesToBase64(new Uint8Array(der));
  const lines = b64.match(/.{1,64}/g) ?? [b64];
  return `-----BEGIN ${label}-----\n${lines.join("\n")}\n-----END ${label}-----`;
}

function sshString(bytes: Uint8Array): Uint8Array {
  const out = new Uint8Array(4 + bytes.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, bytes.length, false);
  out.set(bytes, 4);
  return out;
}

function sshMpint(raw: Uint8Array): Uint8Array {
  let start = 0;
  while (start < raw.length - 1 && raw[start] === 0) start++;
  const trimmed = raw.subarray(start);
  const needsZero = trimmed.length > 0 && (trimmed[0] & 0x80) !== 0;
  const payload = new Uint8Array((needsZero ? 1 : 0) + trimmed.length);
  if (needsZero) payload.set(trimmed, 1);
  else payload.set(trimmed, 0);
  return sshString(payload);
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((acc, p) => acc + p.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

function formatOpenSshPublic(algo: SshAlgo, jwk: JsonWebKey, comment: string): string {
  const enc = new TextEncoder();
  const safeComment = comment.trim() || "nocaputils@local";

  if (algo === "Ed25519" && jwk.x) {
    const rawKey = base64ToBytes(jwk.x);
    const keyType = "ssh-ed25519";
    const blob = concatBytes([sshString(enc.encode(keyType)), sshString(rawKey)]);
    return `${keyType} ${bytesToBase64(blob)} ${safeComment}`;
  }

  if ((algo === "RSA-2048" || algo === "RSA-4096") && jwk.n && jwk.e) {
    const keyType = "ssh-rsa";
    const blob = concatBytes([
      sshString(enc.encode(keyType)),
      sshMpint(base64ToBytes(jwk.e)),
      sshMpint(base64ToBytes(jwk.n)),
    ]);
    return `${keyType} ${bytesToBase64(blob)} ${safeComment}`;
  }

  if ((algo === "ECDSA-P256" || algo === "ECDSA-P384") && jwk.x && jwk.y) {
    const curve = algo === "ECDSA-P256" ? "nistp256" : "nistp384";
    const keyType = `ecdsa-sha2-${curve}`;
    const point = concatBytes([new Uint8Array([0x04]), base64ToBytes(jwk.x), base64ToBytes(jwk.y)]);
    const blob = concatBytes([
      sshString(enc.encode(keyType)),
      sshString(enc.encode(curve)),
      sshString(point),
    ]);
    return `${keyType} ${bytesToBase64(blob)} ${safeComment}`;
  }

  return "";
}

function decodeBase32(input: string): Uint8Array<ArrayBuffer> {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const cleaned = input.toUpperCase().replace(/[^A-Z2-7]/g, "");
  if (!cleaned) return new Uint8Array(new ArrayBuffer(0));
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of cleaned) {
    const idx = alphabet.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  const buf = new ArrayBuffer(out.length);
  const bytes = new Uint8Array(buf);
  bytes.set(out);
  return bytes;
}

function encodeBase32(bytes: Uint8Array): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0;
  let value = 0;
  let out = "";
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += alphabet[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    out += alphabet[(value << (5 - bits)) & 31];
  }
  return out;
}

async function computeTotpCode(
  secretBase32: string,
  algo: TotpAlgo,
  digits: number,
  period: number,
  unixSeconds: number
): Promise<string> {
  const keyBytes = decodeBase32(secretBase32);
  if (keyBytes.length === 0) {
    throw new Error("Invalid Base32 secret.");
  }
  const counter = Math.floor(unixSeconds / period);
  const msgBuf = new ArrayBuffer(8);
  const msgView = new DataView(msgBuf);
  msgView.setUint32(0, Math.floor(counter / 0x1_0000_0000), false);
  msgView.setUint32(4, counter >>> 0, false);

  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: algo },
    false,
    ["sign"]
  );
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", cryptoKey, msgBuf));
  const offset = sig[sig.length - 1] & 0x0f;
  const binCode =
    ((sig[offset] & 0x7f) << 24) |
    ((sig[offset + 1] & 0xff) << 16) |
    ((sig[offset + 2] & 0xff) << 8) |
    (sig[offset + 3] & 0xff);
  return String(binCode % 10 ** digits).padStart(digits, "0");
}

function parseOtpAuthInput(raw: string): {
  secret: string;
  label: string;
  issuer: string;
  algo: TotpAlgo;
  digits: number;
  period: number;
} | null {
  const trimmed = raw.trim();
  if (!trimmed.toLowerCase().startsWith("otpauth://")) return null;
  try {
    const url = new URL(trimmed);
    if (url.hostname !== "totp") return null;
    const secret = url.searchParams.get("secret") ?? "";
    const issuer = url.searchParams.get("issuer") ?? "nocaputils";
    const label = decodeURIComponent(url.pathname.replace(/^\//, "")) || "account@local";
    const algoRaw = (url.searchParams.get("algorithm") ?? "SHA1").toUpperCase();
    const algo: TotpAlgo = algoRaw === "SHA256" || algoRaw === "SHA-256" ? "SHA-256" : "SHA-1";
    const digits = Number(url.searchParams.get("digits")) === 8 ? 8 : 6;
    const periodVal = Number(url.searchParams.get("period"));
    const period = Number.isFinite(periodVal) && periodVal >= 10 && periodVal <= 120 ? Math.round(periodVal) : 30;
    return { secret, label, issuer, algo, digits, period };
  } catch {
    return null;
  }
}

function entropyLabel(bits: number): { label: string; colorClass: string } {
  if (bits < 40) return { label: "Weak", colorClass: "bg-[var(--color-danger)]/20" };
  if (bits < 64) return { label: "Moderate", colorClass: "bg-[var(--color-accent)]/40" };
  if (bits < 100) return { label: "Strong", colorClass: "bg-[var(--color-success)]/30" };
  return { label: "Very strong", colorClass: "bg-[var(--color-success)]/50" };
}

function QueryParamSync({ onTab }: { onTab: (tab: KeygenTab) => void }) {
  const searchParams = useSearchParams();
  const doneRef = useRef(false);
  useEffect(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    const tab = searchParams.get("tab");
    if (tab === "password" || tab === "ssh" || tab === "totp") onTab(tab);
  }, [searchParams, onTab]);
  return null;
}

const HOW_IT_WORKS = [
  "Password & Secrets mode uses crypto.getRandomValues with rejection sampling so every character, word, PIN digit, or 256-bit API key has zero modulo bias.",
  "SSH & Crypto Keypair mode calls Web Crypto SubtleCrypto to generate RSA-2048/4096, ECDSA P-256/P-384, or Ed25519 keys entirely in memory and exports PKCS#8 PEM, SPKI PEM, JWK, and OpenSSH .pub format.",
  "TOTP 2FA mode implements RFC 6238 using HMAC-SHA1/SHA-256 over your Base32 secret or otpauth:// URI, updating every 30 seconds alongside a locally rendered setup QR SVG.",
  "Nothing is ever transmitted, logged, or stored on a server — close the tab to wipe every generated secret from memory.",
];

const FAQS = [
  {
    question: "Why might Ed25519 be unavailable in some browsers?",
    answer:
      "Native Web Crypto Ed25519 key generation is supported in modern Chromium, Firefox, and Safari releases. If your browser runtime lacks it, the studio detects this cleanly and lets you use ECDSA P-256/P-384 or RSA-2048/4096 instead.",
  },
  {
    question: "How is entropy calculated?",
    answer:
      "For random character sets and PINs, entropy is length * log2(pool size). For passphrases, entropy is words * log2(word list length), using a locally bundled 600+ word list. For 256-bit API secrets, entropy is exactly 256 bits.",
  },
  {
    question: "Does the TOTP tab work completely offline?",
    answer:
      "Yes. Both HMAC calculation (Web Crypto) and QR code SVG rendering (local qrcode library) run completely in your browser with zero network calls.",
  },
];

export default function CryptoKeygenClient() {
  const [tab, setTab] = useState<KeygenTab>("password");
  const [statusText, setStatusText] = useState("Ready · Hardware-seeded CSPRNG via Web Crypto API");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Password / Secret state
  const [secretMode, setSecretMode] = useState<SecretMode>("password");
  const [pwLength, setPwLength] = useState(20);
  const [useUpper, setUseUpper] = useState(true);
  const [useLower, setUseLower] = useState(true);
  const [useDigits, setUseDigits] = useState(true);
  const [useSymbols, setUseSymbols] = useState(true);
  const [excludeAmbiguous, setExcludeAmbiguous] = useState(true);
  const [wordCount, setWordCount] = useState(5);
  const [separator, setSeparator] = useState("-");
  const [capitalizeWords, setCapitalizeWords] = useState(false);
  const [appendNumber, setAppendNumber] = useState(true);
  const [pinLength, setPinLength] = useState(6);
  const [apiEncoding, setApiEncoding] = useState<ApiKeyEncoding>("hex");
  const [generatedSecret, setGeneratedSecret] = useState("");
  const [secretEntropy, setSecretEntropy] = useState(0);

  // SSH / Crypto keypair state
  const [sshAlgo, setSshAlgo] = useState<SshAlgo>("Ed25519");
  const [sshComment, setSshComment] = useState("dev@nocaputils.local");
  const [keyBusy, setKeyBusy] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);
  const [keyBundle, setKeyBundle] = useState<{
    privatePem: string;
    publicPem: string;
    openSshPub: string;
    jwkPrivate: string;
    jwkPublic: string;
  } | null>(null);

  // TOTP state
  const [totpInput, setTotpInput] = useState("JBSWY3DPEHPK3PXP");
  const [totpLabel, setTotpLabel] = useState("demo@nocaputils.local");
  const [totpIssuer, setTotpIssuer] = useState("nocaputils");
  const [totpAlgo, setTotpAlgo] = useState<TotpAlgo>("SHA-1");
  const [totpDigits, setTotpDigits] = useState(6);
  const [totpPeriod, setTotpPeriod] = useState(30);
  const [totpCode, setTotpCode] = useState("------");
  const [totpRemaining, setTotpRemaining] = useState(30);
  const [totpError, setTotpError] = useState<string | null>(null);
  const [totpQrSvg, setTotpQrSvg] = useState("");

  const copyValue = useCallback(async (val: string, key: string) => {
    if (!val) return;
    await navigator.clipboard.writeText(val);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1500);
  }, []);

  const generateSecret = useCallback(() => {
    if (secretMode === "password") {
      let pool = "";
      if (useUpper) pool += "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
      if (useLower) pool += "abcdefghijklmnopqrstuvwxyz";
      if (useDigits) pool += "0123456789";
      if (useSymbols) pool += "!@#$%^&*()-_=+[]{};:,.?/~";
      if (excludeAmbiguous) pool = pool.replace(/[0O1lI|`'"]/g, "");
      if (!pool) pool = "abcdefghijkmnopqrstuvwxyz23456789";

      const chars: string[] = [];
      for (let i = 0; i < pwLength; i++) chars.push(pool[secureRandomInt(pool.length)]);
      const out = chars.join("");
      const entropy = pwLength * Math.log2(pool.length);
      setGeneratedSecret(out);
      setSecretEntropy(entropy);
      setStatusText(`Generated ${pwLength}-char password (${entropy.toFixed(1)} bits of entropy)`);
      return;
    }

    if (secretMode === "passphrase") {
      const words: string[] = [];
      for (let i = 0; i < wordCount; i++) {
        let w = PASSPHRASE_WORDS[secureRandomInt(PASSPHRASE_WORDS.length)];
        if (capitalizeWords) w = w.charAt(0).toUpperCase() + w.slice(1);
        words.push(w);
      }
      let extraBits = 0;
      let out = words.join(separator);
      if (appendNumber) {
        out += `${separator}${secureRandomInt(90) + 10}`;
        extraBits = Math.log2(90);
      }
      const entropy = wordCount * Math.log2(PASSPHRASE_WORDS.length) + extraBits;
      setGeneratedSecret(out);
      setSecretEntropy(entropy);
      setStatusText(`Generated ${wordCount}-word passphrase (${entropy.toFixed(1)} bits of entropy)`);
      return;
    }

    if (secretMode === "pin") {
      let out = "";
      for (let i = 0; i < pinLength; i++) out += String(secureRandomInt(10));
      const entropy = pinLength * Math.log2(10);
      setGeneratedSecret(out);
      setSecretEntropy(entropy);
      setStatusText(`Generated ${pinLength}-digit PIN (${entropy.toFixed(1)} bits of entropy)`);
      return;
    }

    // 256-bit API secret
    const raw = new Uint8Array(32);
    crypto.getRandomValues(raw);
    const out =
      apiEncoding === "hex"
        ? bytesToHex(raw)
        : apiEncoding === "base64"
          ? bytesToBase64(raw)
          : bytesToBase64(raw).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    setGeneratedSecret(out);
    setSecretEntropy(256);
    setStatusText(`Generated 256-bit API secret (${apiEncoding.toUpperCase()})`);
  }, [
    apiEncoding,
    appendNumber,
    capitalizeWords,
    excludeAmbiguous,
    pinLength,
    pwLength,
    secretMode,
    separator,
    useDigits,
    useLower,
    useSymbols,
    useUpper,
    wordCount,
  ]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      generateSecret();
    }, 0);
    return () => window.clearTimeout(id);
  }, [generateSecret]);

  const handleGenerateKeypair = useCallback(async () => {
    setKeyBusy(true);
    setKeyError(null);
    setKeyBundle(null);
    setStatusText(`Generating ${sshAlgo} keypair locally via Web Crypto...`);
    try {
      let pair: CryptoKeyPair;
      if (sshAlgo === "Ed25519") {
        try {
          pair = (await crypto.subtle.generateKey(
            { name: "Ed25519" },
            true,
            ["sign", "verify"]
          )) as CryptoKeyPair;
        } catch {
          throw new Error(
            "Your browser does not support native Web Crypto Ed25519 generation/export yet. Select ECDSA P-256, ECDSA P-384, RSA-2048, or RSA-4096 instead."
          );
        }
      } else if (sshAlgo === "RSA-2048" || sshAlgo === "RSA-4096") {
        const modulusLength = sshAlgo === "RSA-2048" ? 2048 : 4096;
        pair = await crypto.subtle.generateKey(
          {
            name: "RSASSA-PKCS1-v1_5",
            modulusLength,
            publicExponent: new Uint8Array([1, 0, 1]),
            hash: "SHA-256",
          },
          true,
          ["sign", "verify"]
        );
      } else {
        const namedCurve = sshAlgo === "ECDSA-P256" ? "P-256" : "P-384";
        pair = await crypto.subtle.generateKey(
          { name: "ECDSA", namedCurve },
          true,
          ["sign", "verify"]
        );
      }

      const [pkcs8, spki, jwkPub, jwkPriv] = await Promise.all([
        crypto.subtle.exportKey("pkcs8", pair.privateKey),
        crypto.subtle.exportKey("spki", pair.publicKey),
        crypto.subtle.exportKey("jwk", pair.publicKey),
        crypto.subtle.exportKey("jwk", pair.privateKey),
      ]);

      const privatePem = wrapPem("PRIVATE KEY", pkcs8);
      const publicPem = wrapPem("PUBLIC KEY", spki);
      const openSshPub = formatOpenSshPublic(sshAlgo, jwkPub, sshComment);

      setKeyBundle({
        privatePem,
        publicPem,
        openSshPub,
        jwkPrivate: JSON.stringify(jwkPriv, null, 2),
        jwkPublic: JSON.stringify(jwkPub, null, 2),
      });
      setStatusText(`Generated ${sshAlgo} keypair (PKCS#8 PEM, SPKI PEM, OpenSSH .pub, JWK)`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to generate keypair.";
      setKeyError(msg);
      setStatusText("Keypair generation unavailable for selected algorithm.");
    } finally {
      setKeyBusy(false);
    }
  }, [sshAlgo, sshComment]);

  // Derived TOTP secret and otpauth URI
  const parsedOtp = useMemo(() => parseOtpAuthInput(totpInput), [totpInput]);
  const activeSecret = parsedOtp ? parsedOtp.secret : totpInput.replace(/\s+/g, "").toUpperCase();
  const activeLabel = parsedOtp ? parsedOtp.label : totpLabel;
  const activeIssuer = parsedOtp ? parsedOtp.issuer : totpIssuer;
  const activeAlgo = parsedOtp ? parsedOtp.algo : totpAlgo;
  const activeDigits = parsedOtp ? parsedOtp.digits : totpDigits;
  const activePeriod = parsedOtp ? parsedOtp.period : totpPeriod;

  const otpAuthUri = useMemo(() => {
    if (!activeSecret) return "";
    const params = new URLSearchParams({
      secret: activeSecret,
      issuer: activeIssuer || "nocaputils",
      algorithm: activeAlgo.replace("-", ""),
      digits: String(activeDigits),
      period: String(activePeriod),
    });
    return `otpauth://totp/${encodeURIComponent(activeLabel || "account@local")}?${params.toString()}`;
  }, [activeAlgo, activeDigits, activeIssuer, activeLabel, activePeriod, activeSecret]);

  // Live TOTP clock tick
  useEffect(() => {
    if (tab !== "totp") return;
    let cancelled = false;

    const tick = async () => {
      const nowSec = Math.floor(Date.now() / 1000);
      const rem = activePeriod - (nowSec % activePeriod);
      if (!cancelled) setTotpRemaining(rem);

      if (!activeSecret) {
        if (!cancelled) {
          setTotpCode("------");
          setTotpError("Enter a Base32 secret or paste an otpauth:// URI.");
        }
        return;
      }
      try {
        const code = await computeTotpCode(activeSecret, activeAlgo, activeDigits, activePeriod, nowSec);
        if (!cancelled) {
          setTotpCode(code);
          setTotpError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setTotpCode("------");
          setTotpError(err instanceof Error ? err.message : "Invalid TOTP configuration.");
        }
      }
    };

    tick();
    const id = window.setInterval(tick, 1000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [activeAlgo, activeDigits, activePeriod, activeSecret, tab]);

  // Generate local QR SVG for TOTP setup
  useEffect(() => {
    if (tab !== "totp" || !otpAuthUri) return;
    let cancelled = false;
    QRCode.toString(otpAuthUri, {
      type: "svg",
      width: 180,
      margin: 1,
      color: { dark: "#111111", light: "#FFFFFF" },
    })
      .then((svg) => {
        if (!cancelled) setTotpQrSvg(svg);
      })
      .catch(() => {
        if (!cancelled) setTotpQrSvg("");
      });
    return () => {
      cancelled = true;
    };
  }, [otpAuthUri, tab]);

  const handleRandomTotpSecret = useCallback(() => {
    const raw = new Uint8Array(20);
    crypto.getRandomValues(raw);
    setTotpInput(encodeBase32(raw));
    setStatusText("Generated new 160-bit Base32 TOTP secret");
  }, []);

  const webMcpTools = useMemo(
    () => [
      {
        name: "generate_password",
        description: "Generate a CSPRNG password, passphrase, PIN, or 256-bit API secret and return it with entropy bits.",
        inputSchema: {
          type: "object",
          properties: {
            mode: { type: "string", enum: ["password", "passphrase", "pin", "apikey"] },
            length: { type: "number" },
          },
        },
        execute: (args: Record<string, unknown>) => {
          if (args.mode === "password" || args.mode === "passphrase" || args.mode === "pin" || args.mode === "apikey") {
            setTab("password");
            setSecretMode(args.mode);
          }
          if (typeof args.length === "number" && Number.isFinite(args.length)) {
            if (args.mode === "passphrase") setWordCount(Math.min(12, Math.max(3, Math.round(args.length))));
            else if (args.mode === "pin") setPinLength(Math.min(12, Math.max(4, Math.round(args.length))));
            else setPwLength(Math.min(128, Math.max(8, Math.round(args.length))));
          }
          generateSecret();
          return `Generated secret (${secretEntropy.toFixed(1)} bits entropy).`;
        },
      },
      {
        name: "switch_keygen_tab",
        description: "Switch between password, ssh, and totp studio tabs.",
        inputSchema: {
          type: "object",
          properties: { tab: { type: "string", enum: ["password", "ssh", "totp"] } },
          required: ["tab"],
        },
        execute: (args: Record<string, unknown>) => {
          if (args.tab === "password" || args.tab === "ssh" || args.tab === "totp") {
            setTab(args.tab);
            return `Switched to ${args.tab} tab.`;
          }
          return "Invalid tab.";
        },
      },
    ],
    [generateSecret, secretEntropy]
  );

  useWebMCP(webMcpTools);

  const strength = entropyLabel(secretEntropy);

  return (
    <ToolPageShell
      toolId="crypto-keygen"
      statusText={statusText}
      toolState={keyBusy ? "processing" : keyError || totpError ? "error" : "ready"}
      howItWorks={HOW_IT_WORKS}
      faqs={FAQS}
    >
      <QueryParamSync onTab={setTab} />

      {/* Tab Navigation */}
      <div className="inline-flex w-fit flex-wrap border-[3px] border-[var(--border-main)] bg-[var(--bg-panel)]" role="tablist" aria-label="Keygen modes">
        {(
          [
            { id: "password", label: "Passwords & secrets", icon: "ShieldCheck" },
            { id: "ssh", label: "SSH & crypto keys", icon: "KeyRound" },
            { id: "totp", label: "TOTP 2FA codes", icon: "Clock" },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            onClick={() => setTab(item.id)}
            className={`inline-flex h-11 items-center gap-2 px-4 text-sm font-bold ${
              tab === item.id
                ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                : "text-[var(--text-main)] hover:bg-[var(--bg-panel-muted)]"
            }`}
          >
            <ToolIcon name={item.icon} size={15} />
            <span>{item.label}</span>
          </button>
        ))}
      </div>

      {/* Password & Secrets Tab */}
      {tab === "password" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="neo-panel flex flex-col gap-4 p-5 lg:col-span-5">
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: "password", label: "Password" },
                  { id: "passphrase", label: "Passphrase" },
                  { id: "pin", label: "Numeric PIN" },
                  { id: "apikey", label: "256-bit API key" },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={secretMode === m.id}
                  onClick={() => setSecretMode(m.id)}
                  className={`h-10 border-2 border-[var(--border-main)] px-3 text-xs font-bold ${
                    secretMode === m.id
                      ? "bg-[var(--text-main)] text-[var(--bg-panel)]"
                      : "bg-[var(--bg-page)] text-[var(--text-main)] hover:bg-[var(--bg-panel-muted)]"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {secretMode === "password" && (
              <div className="flex flex-col gap-3">
                <label className="flex items-center justify-between text-sm font-bold">
                  <span>Length</span>
                  <span className="tabular-nums">{pwLength}</span>
                </label>
                <input
                  type="range"
                  min={8}
                  max={128}
                  value={pwLength}
                  onChange={(e) => setPwLength(Number(e.target.value))}
                  aria-label="Password length"
                  className="w-full"
                />
                <div className="grid grid-cols-2 gap-2 text-xs font-semibold">
                  {[
                    { label: "Uppercase (A-Z)", checked: useUpper, set: setUseUpper },
                    { label: "Lowercase (a-z)", checked: useLower, set: setUseLower },
                    { label: "Digits (0-9)", checked: useDigits, set: setUseDigits },
                    { label: "Symbols (!@#)", checked: useSymbols, set: setUseSymbols },
                  ].map((opt) => (
                    <label key={opt.label} className="flex items-center gap-2 border border-[var(--border-main)] bg-[var(--bg-page)] px-2.5 py-2 cursor-pointer">
                      <input type="checkbox" checked={opt.checked} onChange={(e) => opt.set(e.target.checked)} />
                      <span>{opt.label}</span>
                    </label>
                  ))}
                </div>
                <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                  <input type="checkbox" checked={excludeAmbiguous} onChange={(e) => setExcludeAmbiguous(e.target.checked)} />
                  <span>Exclude ambiguous characters (0, O, 1, l, I)</span>
                </label>
              </div>
            )}

            {secretMode === "passphrase" && (
              <div className="flex flex-col gap-3">
                <label className="flex items-center justify-between text-sm font-bold">
                  <span>Words (from {PASSPHRASE_WORDS.length}-word list)</span>
                  <span className="tabular-nums">{wordCount}</span>
                </label>
                <input
                  type="range"
                  min={3}
                  max={12}
                  value={wordCount}
                  onChange={(e) => setWordCount(Number(e.target.value))}
                  aria-label="Passphrase word count"
                  className="w-full"
                />
                <div>
                  <label htmlFor="pp-sep" className="mb-1 block text-xs font-bold">Separator</label>
                  <select
                    id="pp-sep"
                    value={separator}
                    onChange={(e) => setSeparator(e.target.value)}
                    className="h-10 w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] px-2.5 text-sm"
                  >
                    <option value="-">Hyphen (-)</option>
                    <option value=".">Period (.)</option>
                    <option value="_">Underscore (_)</option>
                    <option value=" ">Space ( )</option>
                  </select>
                </div>
                <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                  <input type="checkbox" checked={capitalizeWords} onChange={(e) => setCapitalizeWords(e.target.checked)} />
                  <span>Capitalize each word</span>
                </label>
                <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                  <input type="checkbox" checked={appendNumber} onChange={(e) => setAppendNumber(e.target.checked)} />
                  <span>Append random 2-digit number</span>
                </label>
              </div>
            )}

            {secretMode === "pin" && (
              <div className="flex flex-col gap-3">
                <label className="flex items-center justify-between text-sm font-bold">
                  <span>PIN length</span>
                  <span className="tabular-nums">{pinLength} digits</span>
                </label>
                <input
                  type="range"
                  min={4}
                  max={12}
                  value={pinLength}
                  onChange={(e) => setPinLength(Number(e.target.value))}
                  aria-label="PIN length"
                  className="w-full"
                />
              </div>
            )}

            {secretMode === "apikey" && (
              <div className="flex flex-col gap-2">
                <label htmlFor="api-encoding" className="text-xs font-bold">Output encoding (32 random bytes)</label>
                <select
                  id="api-encoding"
                  value={apiEncoding}
                  onChange={(e) => setApiEncoding(e.target.value as ApiKeyEncoding)}
                  className="h-10 w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] px-2.5 text-sm"
                >
                  <option value="hex">Hex (64 chars)</option>
                  <option value="base64">Base64 (44 chars)</option>
                  <option value="base64url">Base64URL (43 chars)</option>
                </select>
              </div>
            )}

            <button
              type="button"
              onClick={generateSecret}
              className="neo-button inline-flex h-11 items-center justify-center gap-2 bg-[var(--color-accent)] px-4 text-sm font-black text-[var(--color-accent-ink)]"
            >
              <ToolIcon name="RefreshCw" size={15} />
              <span>Regenerate</span>
            </button>
          </div>

          <div className="neo-panel flex flex-col justify-between gap-4 p-5 lg:col-span-7">
            <div>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-bold text-[var(--text-main)]">Generated value</span>
                <span className={`border-2 border-[var(--border-main)] px-2.5 py-0.5 text-xs font-bold tabular-nums ${strength.colorClass}`}>
                  {secretEntropy.toFixed(1)} bits · {strength.label}
                </span>
              </div>
              <div className="border-2 border-[var(--border-main)] bg-[var(--bg-page)] p-5 font-mono text-lg font-bold break-all text-[var(--text-main)] sm:text-xl">
                {generatedSecret || "—"}
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => copyValue(generatedSecret, "secret")}
                  className="neo-button inline-flex h-10 items-center gap-2 bg-[var(--color-accent)] px-4 text-sm font-bold text-[var(--color-accent-ink)]"
                >
                  <ToolIcon name={copiedKey === "secret" ? "Check" : "Copy"} size={15} />
                  <span>{copiedKey === "secret" ? "Copied" : "Copy value"}</span>
                </button>
                <button
                  type="button"
                  onClick={generateSecret}
                  className="inline-flex h-10 items-center gap-2 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-4 text-sm font-bold hover:bg-[var(--bg-panel-muted)]"
                >
                  <ToolIcon name="RefreshCw" size={15} />
                  <span>Roll new</span>
                </button>
              </div>
            </div>

            <div className="border-t border-black/15 pt-4 text-xs text-[var(--text-soft)]">
              Estimated search space: <strong className="text-[var(--text-main)] tabular-nums">~2^{Math.round(secretEntropy)}</strong> combinations. Generated with <code className="font-mono">crypto.getRandomValues()</code> using rejection sampling.
            </div>
          </div>
        </div>
      )}

      {/* SSH & Crypto Keypair Tab */}
      {tab === "ssh" && (
        <div className="flex flex-col gap-4">
          <div className="neo-panel grid grid-cols-1 gap-4 p-5 md:grid-cols-12 md:items-end">
            <div className="md:col-span-4">
              <label htmlFor="ssh-algo" className="mb-1.5 block text-xs font-bold">Key algorithm</label>
              <select
                id="ssh-algo"
                value={sshAlgo}
                onChange={(e) => setSshAlgo(e.target.value as SshAlgo)}
                className="h-11 w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] px-3 text-sm font-semibold"
              >
                <option value="Ed25519">Ed25519 (recommended)</option>
                <option value="RSA-2048">RSA-2048</option>
                <option value="RSA-4096">RSA-4096</option>
                <option value="ECDSA-P256">ECDSA P-256</option>
                <option value="ECDSA-P384">ECDSA P-384</option>
              </select>
            </div>
            <div className="md:col-span-5">
              <label htmlFor="ssh-comment" className="mb-1.5 block text-xs font-bold">OpenSSH comment</label>
              <input
                id="ssh-comment"
                type="text"
                value={sshComment}
                onChange={(e) => setSshComment(e.target.value)}
                placeholder="user@laptop"
                className="h-11 w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] px-3 text-sm"
              />
            </div>
            <div className="md:col-span-3">
              <button
                type="button"
                onClick={handleGenerateKeypair}
                disabled={keyBusy}
                aria-busy={keyBusy}
                className="neo-button inline-flex h-11 w-full items-center justify-center gap-2 bg-[var(--color-accent)] px-4 text-sm font-black text-[var(--color-accent-ink)]"
              >
                <ToolIcon name="KeyRound" size={15} />
                <span>{keyBusy ? "Generating..." : "Generate keypair"}</span>
              </button>
            </div>
          </div>

          {keyError && (
            <div role="alert" className="border-2 border-[var(--border-main)] bg-[var(--color-danger)]/15 p-4 text-sm font-semibold text-[var(--text-main)]">
              {keyError}
            </div>
          )}

          {keyBundle && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {[
                {
                  id: "openssh",
                  title: "OpenSSH public key (.pub)",
                  content: keyBundle.openSshPub,
                  filename: `id_${sshAlgo.toLowerCase().replace("-", "_")}.pub`,
                },
                {
                  id: "priv-pem",
                  title: "Private key (PKCS#8 PEM)",
                  content: keyBundle.privatePem,
                  filename: `id_${sshAlgo.toLowerCase().replace("-", "_")}_pkcs8.pem`,
                },
                {
                  id: "pub-pem",
                  title: "Public key (SPKI PEM)",
                  content: keyBundle.publicPem,
                  filename: `id_${sshAlgo.toLowerCase().replace("-", "_")}_spki.pem`,
                },
                {
                  id: "jwk",
                  title: "Public & Private JWK",
                  content: JSON.stringify(
                    { publicJwk: JSON.parse(keyBundle.jwkPublic), privateJwk: JSON.parse(keyBundle.jwkPrivate) },
                    null,
                    2
                  ),
                  filename: `id_${sshAlgo.toLowerCase().replace("-", "_")}.jwk.json`,
                },
              ].map((block) => (
                <div key={block.id} className="neo-panel flex flex-col gap-2 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-sm font-bold text-[var(--text-main)]">{block.title}</h2>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => copyValue(block.content, block.id)}
                        className="inline-flex h-8 items-center gap-1 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 text-xs font-bold hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)]"
                      >
                        <ToolIcon name={copiedKey === block.id ? "Check" : "Copy"} size={12} />
                        <span>{copiedKey === block.id ? "Copied" : "Copy"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          triggerBlobDownload(new Blob([block.content], { type: "text/plain;charset=utf-8" }), block.filename)
                        }
                        className="inline-flex h-8 items-center gap-1 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 text-xs font-bold hover:bg-[var(--bg-panel-muted)]"
                      >
                        <ToolIcon name="Download" size={12} />
                        <span>Save</span>
                      </button>
                    </div>
                  </div>
                  <textarea
                    readOnly
                    rows={block.id === "openssh" ? 4 : 8}
                    value={block.content}
                    aria-label={block.title}
                    className="w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] p-3 font-mono text-xs text-[var(--text-main)] break-all"
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TOTP 2FA Tab */}
      {tab === "totp" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="neo-panel flex flex-col gap-4 p-5 lg:col-span-6">
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label htmlFor="totp-secret" className="text-xs font-bold">Base32 secret or otpauth:// URI</label>
                <button
                  type="button"
                  onClick={handleRandomTotpSecret}
                  className="text-xs font-bold underline hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)]"
                >
                  Generate random secret
                </button>
              </div>
              <input
                id="totp-secret"
                type="text"
                value={totpInput}
                onChange={(e) => setTotpInput(e.target.value)}
                placeholder="JBSWY3DPEHPK3PXP or otpauth://totp/..."
                className="h-11 w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] px-3 font-mono text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="totp-issuer" className="mb-1 block text-xs font-bold">Issuer</label>
                <input
                  id="totp-issuer"
                  type="text"
                  value={activeIssuer}
                  disabled={Boolean(parsedOtp)}
                  onChange={(e) => setTotpIssuer(e.target.value)}
                  className="h-10 w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] px-2.5 text-sm disabled:opacity-60"
                />
              </div>
              <div>
                <label htmlFor="totp-label" className="mb-1 block text-xs font-bold">Account label</label>
                <input
                  id="totp-label"
                  type="text"
                  value={activeLabel}
                  disabled={Boolean(parsedOtp)}
                  onChange={(e) => setTotpLabel(e.target.value)}
                  className="h-10 w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] px-2.5 text-sm disabled:opacity-60"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label htmlFor="totp-algo" className="mb-1 block text-xs font-bold">Algorithm</label>
                <select
                  id="totp-algo"
                  value={activeAlgo}
                  disabled={Boolean(parsedOtp)}
                  onChange={(e) => setTotpAlgo(e.target.value as TotpAlgo)}
                  className="h-10 w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] px-2 text-sm disabled:opacity-60"
                >
                  <option value="SHA-1">SHA-1</option>
                  <option value="SHA-256">SHA-256</option>
                </select>
              </div>
              <div>
                <label htmlFor="totp-digits" className="mb-1 block text-xs font-bold">Digits</label>
                <select
                  id="totp-digits"
                  value={activeDigits}
                  disabled={Boolean(parsedOtp)}
                  onChange={(e) => setTotpDigits(Number(e.target.value))}
                  className="h-10 w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] px-2 text-sm disabled:opacity-60"
                >
                  <option value={6}>6 digits</option>
                  <option value={8}>8 digits</option>
                </select>
              </div>
              <div>
                <label htmlFor="totp-period" className="mb-1 block text-xs font-bold">Period (s)</label>
                <input
                  id="totp-period"
                  type="number"
                  min={10}
                  max={120}
                  value={activePeriod}
                  disabled={Boolean(parsedOtp)}
                  onChange={(e) => setTotpPeriod(Math.min(120, Math.max(10, Number(e.target.value) || 30)))}
                  className="h-10 w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] px-2 text-sm tabular-nums disabled:opacity-60"
                />
              </div>
            </div>

            {totpError && (
              <div role="alert" className="border-2 border-[var(--border-main)] bg-[var(--color-danger)]/15 px-3 py-2 text-sm font-semibold">
                {totpError}
              </div>
            )}
          </div>

          <div className="neo-panel flex flex-col items-center justify-between gap-4 p-6 lg:col-span-6">
            <div className="w-full text-center">
              <p className="text-xs font-bold text-[var(--text-soft)]">Current RFC 6238 code</p>
              <div className="mt-2 font-mono text-5xl font-black tracking-[0.14em] tabular-nums text-[var(--text-main)]">
                {totpCode.length === 6 ? `${totpCode.slice(0, 3)} ${totpCode.slice(3)}` : totpCode}
              </div>
              <div className="mx-auto mt-4 h-3 w-full max-w-xs overflow-hidden border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)]">
                <div
                  className="h-full origin-left bg-[var(--color-accent)] transition-transform duration-300"
                  style={{ transform: `scaleX(${Math.max(0, Math.min(1, totpRemaining / activePeriod))})` }}
                />
              </div>
              <p className="mt-2 text-xs font-bold text-[var(--text-soft)] tabular-nums">
                Refreshes in {totpRemaining}s ({activeAlgo})
              </p>
              <button
                type="button"
                onClick={() => copyValue(totpCode, "totp")}
                className="neo-button mt-3 inline-flex h-10 items-center gap-2 bg-[var(--color-accent)] px-5 text-sm font-bold text-[var(--color-accent-ink)]"
              >
                <ToolIcon name={copiedKey === "totp" ? "Check" : "Copy"} size={14} />
                <span>{copiedKey === "totp" ? "Copied" : "Copy code"}</span>
              </button>
            </div>

            {totpQrSvg && (
              <div className="flex flex-col items-center border-t border-black/15 pt-4">
                <div
                  className="border-2 border-[var(--border-main)] bg-white p-2"
                  aria-label="TOTP setup QR code"
                  dangerouslySetInnerHTML={{ __html: totpQrSvg }}
                />
                <p className="mt-2 text-xs text-[var(--text-soft)]">Local setup QR SVG (zero network calls)</p>
              </div>
            )}
          </div>
        </div>
      )}
    </ToolPageShell>
  );
}
