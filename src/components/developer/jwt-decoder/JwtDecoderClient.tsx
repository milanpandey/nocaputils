"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import ToolPageShell from "@/components/ToolPageShell";
import ToolIcon from "@/components/ui/ToolIcon";
import { useWebMCP } from "@/hooks/useWebMCP";
import { useHandoffFiles } from "@/hooks/useHandoffFiles";
import {
  CopyButton,
  PanelHeader,
  StudioTabBar,
  useCopyFeedback,
  type TabOption,
} from "@/components/developer/_shared/DeveloperUI";

type JwtTab = "decode" | "sign";
type HsAlg = "HS256" | "HS384" | "HS512";

const TABS: TabOption<JwtTab>[] = [
  { id: "decode", label: "Decode & Verify", icon: "KeyRound" },
  { id: "sign", label: "Sign / Generate JWT", icon: "ShieldCheck" },
];

const SAMPLE_SECRET = "your-256-bit-secret";
const SAMPLE_TOKEN =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyLCJleHAiOjIwMTYyMzkwMjIsInJvbGUiOiJhZG1pbiJ9.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c";

const DEFAULT_SIGN_PAYLOAD = JSON.stringify(
  {
    sub: "user_42",
    name: "Ada Lovelace",
    role: "admin",
    iat: 1766139734,
    exp: 1797675734,
  },
  null,
  2
);

const TIMESTAMP_FIELDS = ["iat", "exp", "nbf", "auth_time", "updated_at"];

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function textToBase64Url(text: string): string {
  return bytesToBase64Url(new TextEncoder().encode(text));
}

function base64UrlToBytes(str: string): Uint8Array {
  let b64 = str.replace(/-/g, "+").replace(/_/g, "/");
  while (b64.length % 4 !== 0) b64 += "=";
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

interface JwtParts {
  header: Record<string, unknown>;
  payload: Record<string, unknown>;
  signature: string;
  signingInput: string;
}

function decodeJwt(token: string): JwtParts | null {
  try {
    const parts = token.trim().split(".");
    if (parts.length !== 3) return null;
    const dec = new TextDecoder();
    const header = JSON.parse(dec.decode(base64UrlToBytes(parts[0]))) as Record<string, unknown>;
    const payload = JSON.parse(dec.decode(base64UrlToBytes(parts[1]))) as Record<string, unknown>;
    return {
      header,
      payload,
      signature: parts[2],
      signingInput: `${parts[0]}.${parts[1]}`,
    };
  } catch {
    return null;
  }
}

function pemToDer(pem: string): ArrayBuffer {
  const cleaned = pem
    .replace(/-----BEGIN [A-Z0-9 ]+-----/g, "")
    .replace(/-----END [A-Z0-9 ]+-----/g, "")
    .replace(/\s+/g, "");
  const bin = atob(cleaned);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

function hashForAlg(alg: string): "SHA-256" | "SHA-384" | "SHA-512" | null {
  if (alg.endsWith("256")) return "SHA-256";
  if (alg.endsWith("384")) return "SHA-384";
  if (alg.endsWith("512")) return "SHA-512";
  return null;
}

async function signHmacJwt(alg: HsAlg, payloadObj: Record<string, unknown>, secret: string): Promise<string> {
  const headerB64 = textToBase64Url(JSON.stringify({ alg, typ: "JWT" }));
  const payloadB64 = textToBase64Url(JSON.stringify(payloadObj));
  const signingInput = `${headerB64}.${payloadB64}`;
  const hash = hashForAlg(alg) ?? "SHA-256";
  const key = await crypto.subtle.importKey(
    "raw",
    toArrayBuffer(new TextEncoder().encode(secret)),
    { name: "HMAC", hash: { name: hash } },
    false,
    ["sign"]
  );
  const sigBuf = await crypto.subtle.sign(
    "HMAC",
    key,
    toArrayBuffer(new TextEncoder().encode(signingInput))
  );
  return `${signingInput}.${bytesToBase64Url(new Uint8Array(sigBuf))}`;
}

async function verifyJwtSignature(
  decoded: JwtParts,
  keyMaterial: string
): Promise<{ valid: boolean; detail: string }> {
  const alg = String(decoded.header.alg ?? "");
  const hash = hashForAlg(alg);
  if (!hash) {
    return { valid: false, detail: `Unsupported algorithm "${alg}". Supported: HS256/384/512, RS256, ES256.` };
  }
  const data = toArrayBuffer(new TextEncoder().encode(decoded.signingInput));
  const sig = toArrayBuffer(base64UrlToBytes(decoded.signature));

  if (alg.startsWith("HS")) {
    const key = await crypto.subtle.importKey(
      "raw",
      toArrayBuffer(new TextEncoder().encode(keyMaterial)),
      { name: "HMAC", hash: { name: hash } },
      false,
      ["verify"]
    );
    const ok = await crypto.subtle.verify("HMAC", key, sig, data);
    return {
      valid: ok,
      detail: ok ? `Valid ${alg} HMAC signature.` : `Invalid ${alg} signature for this secret.`,
    };
  }

  if (alg === "RS256" || alg === "RS384" || alg === "RS512") {
    const trimmed = keyMaterial.trim();
    const isJwk = trimmed.startsWith("{");
    const key = isJwk
      ? await crypto.subtle.importKey(
          "jwk",
          JSON.parse(trimmed) as JsonWebKey,
          { name: "RSASSA-PKCS1-v1_5", hash: { name: hash } },
          false,
          ["verify"]
        )
      : await crypto.subtle.importKey(
          "spki",
          pemToDer(trimmed),
          { name: "RSASSA-PKCS1-v1_5", hash: { name: hash } },
          false,
          ["verify"]
        );
    const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, sig, data);
    return {
      valid: ok,
      detail: ok ? `Valid ${alg} RSA signature.` : `Invalid ${alg} signature for this public key.`,
    };
  }

  if (alg === "ES256" || alg === "ES384" || alg === "ES512") {
    const curve = alg === "ES256" ? "P-256" : alg === "ES384" ? "P-384" : "P-521";
    const trimmed = keyMaterial.trim();
    const isJwk = trimmed.startsWith("{");
    const key = isJwk
      ? await crypto.subtle.importKey(
          "jwk",
          JSON.parse(trimmed) as JsonWebKey,
          { name: "ECDSA", namedCurve: curve },
          false,
          ["verify"]
        )
      : await crypto.subtle.importKey(
          "spki",
          pemToDer(trimmed),
          { name: "ECDSA", namedCurve: curve },
          false,
          ["verify"]
        );
    const ok = await crypto.subtle.verify({ name: "ECDSA", hash: { name: hash } }, key, sig, data);
    return {
      valid: ok,
      detail: ok ? `Valid ${alg} ECDSA signature.` : `Invalid ${alg} signature for this public key.`,
    };
  }

  return { valid: false, detail: `Algorithm "${alg}" verification is not supported.` };
}

function formatTimestamp(ts: number): string {
  try {
    return new Date(ts * 1000).toLocaleString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      timeZoneName: "short",
    });
  } catch {
    return "Invalid timestamp";
  }
}

function formatCountdown(exp: number, nowSec: number): { label: string; isExpired: boolean } {
  const diff = exp - nowSec;
  if (diff <= 0) return { label: "Expired", isExpired: true };
  const days = Math.floor(diff / 86400);
  const hours = Math.floor((diff % 86400) / 3600);
  const minutes = Math.floor((diff % 3600) / 60);
  const seconds = diff % 60;
  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0) parts.push(`${minutes}m`);
  parts.push(`${seconds}s`);
  return { label: parts.join(" "), isExpired: false };
}

const HOW_IT_WORKS = [
  "Paste any JWT token into Decode & Verify to inspect its decoded header, payload claims, humanized iat/exp/nbf timestamps, and expiry status.",
  "Supply an HMAC secret (HS256/HS384/HS512) or a PEM/JWK public key (RS256/ES256) to cryptographically verify the signature using the native Web Crypto API.",
  "Switch to Sign / Generate JWT to construct custom JSON claims and mint HS256, HS384, or HS512 test tokens completely offline.",
];

const FAQS = [
  {
    question: "Do my production JWT tokens or signing secrets leave the browser?",
    answer:
      "Never. Both decoding and cryptographic HMAC/RSA/ECDSA signing & verification run locally via window.crypto.subtle with zero server requests.",
  },
  {
    question: "Which public key formats are supported for RS256 and ES256 verification?",
    answer:
      "Paste either an SPKI PEM public key (-----BEGIN PUBLIC KEY-----) or a JSON Web Key (JWK) object directly into the verification box.",
  },
  {
    question: "Why does the sample HS256 token show as valid?",
    answer:
      "Because it is signed with the standard RFC example secret 'your-256-bit-secret', prefilled so you can verify live Web Crypto validation immediately.",
  },
];

function JwtDecoderInner() {
  const searchParams = useSearchParams();
  const initialTab = searchParams.get("tab") as JwtTab | null;
  const validTab = initialTab === "sign" ? "sign" : "decode";

  const [activeTab, setActiveTab] = useState<JwtTab>(validTab);
  const [token, setToken] = useState(SAMPLE_TOKEN);
  const [verifyKey, setVerifyKey] = useState(SAMPLE_SECRET);
  const [verifyStatus, setVerifyStatus] = useState<{ state: "idle" | "valid" | "invalid" | "error"; detail: string }>({
    state: "idle",
    detail: "",
  });
  const [nowSec, setNowSec] = useState<number | null>(null);

  // Sign tab state
  const [signAlg, setSignAlg] = useState<HsAlg>("HS256");
  const [signSecret, setSignSecret] = useState(SAMPLE_SECRET);
  const [signPayloadText, setSignPayloadText] = useState(DEFAULT_SIGN_PAYLOAD);
  const [signedToken, setSignedToken] = useState("");
  const [signError, setSignError] = useState<string | null>(null);

  const { copiedKey, copy } = useCopyFeedback();

  useHandoffFiles((files) => {
    const f = files[0];
    if (!f) return;
    void f.text().then((text) => {
      const cleaned = text.trim();
      if (cleaned) {
        setActiveTab("decode");
        setToken(cleaned);
      }
    });
  });

  useEffect(() => {
    const startId = setTimeout(() => setNowSec(Math.floor(Date.now() / 1000)), 0);
    const interval = setInterval(() => setNowSec(Math.floor(Date.now() / 1000)), 1000);
    return () => {
      clearTimeout(startId);
      clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    const param = searchParams.get("tab");
    if (param === "decode" || param === "sign") setActiveTab(param);
  }, [searchParams]);

  const decoded = useMemo(() => decodeJwt(token), [token]);

  const handleVerify = useCallback(async () => {
    if (!decoded) {
      setVerifyStatus({ state: "error", detail: "Enter a valid three-part JWT first." });
      return;
    }
    if (!verifyKey.trim()) {
      setVerifyStatus({ state: "error", detail: "Enter a secret or public key (PEM/JWK)." });
      return;
    }
    try {
      const res = await verifyJwtSignature(decoded, verifyKey);
      setVerifyStatus({ state: res.valid ? "valid" : "invalid", detail: res.detail });
    } catch (err) {
      setVerifyStatus({
        state: "error",
        detail: err instanceof Error ? err.message : "Verification error.",
      });
    }
  }, [decoded, verifyKey]);

  const handleSign = useCallback(async () => {
    try {
      setSignError(null);
      const parsed = JSON.parse(signPayloadText) as Record<string, unknown>;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("Payload must be a JSON object.");
      }
      if (!signSecret) throw new Error("Secret key cannot be empty.");
      const jwt = await signHmacJwt(signAlg, parsed, signSecret);
      setSignedToken(jwt);
    } catch (err) {
      setSignError(err instanceof Error ? err.message : "Signing failed.");
      setSignedToken("");
    }
  }, [signAlg, signPayloadText, signSecret]);

  const mcpTools = useMemo(
    () => [
      {
        name: "decode_jwt",
        description: "Decode a JWT token into header, payload, and signature parts.",
        inputSchema: {
          type: "object",
          properties: { token: { type: "string" } },
          required: ["token"],
        },
        execute: (args: Record<string, unknown>) => {
          const raw = String(args.token ?? "");
          setToken(raw);
          setActiveTab("decode");
          const parts = decodeJwt(raw);
          return parts ? JSON.stringify(parts, null, 2) : "Invalid JWT token.";
        },
      },
      {
        name: "sign_jwt",
        description: "Sign a JSON payload as an HS256/HS384/HS512 JWT using Web Crypto.",
        inputSchema: {
          type: "object",
          properties: {
            alg: { type: "string", enum: ["HS256", "HS384", "HS512"] },
            payload: { type: "object" },
            secret: { type: "string" },
          },
          required: ["payload", "secret"],
        },
        execute: async (args: Record<string, unknown>) => {
          const alg = (args.alg as HsAlg) || "HS256";
          const payload = (args.payload ?? {}) as Record<string, unknown>;
          const secret = String(args.secret ?? "");
          const jwt = await signHmacJwt(alg, payload, secret);
          setSignAlg(alg);
          setSignPayloadText(JSON.stringify(payload, null, 2));
          setSignSecret(secret);
          setSignedToken(jwt);
          setActiveTab("sign");
          return jwt;
        },
      },
    ],
    []
  );
  useWebMCP(mcpTools);

  const renderClaimValue = (key: string, value: unknown) => {
    if (TIMESTAMP_FIELDS.includes(key) && typeof value === "number") {
      const countdown = key === "exp" && nowSec !== null ? formatCountdown(value, nowSec) : null;
      return (
        <span className="tabular-nums">
          <span className="text-blue-700 dark:text-blue-400">{value}</span>
          <span className="ml-2 text-[var(--text-soft)]">({formatTimestamp(value)})</span>
          {countdown && (
            <span
              className={`ml-2 border border-[var(--border-main)] px-1.5 py-0.5 text-[10px] font-bold ${
                countdown.isExpired
                  ? "bg-rose-600 text-white"
                  : "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
              }`}
            >
              {countdown.label}
            </span>
          )}
        </span>
      );
    }
    if (typeof value === "string") {
      return <span className="text-emerald-700 dark:text-emerald-400">&quot;{value}&quot;</span>;
    }
    if (typeof value === "number") {
      return <span className="text-blue-700 dark:text-blue-400">{value}</span>;
    }
    if (typeof value === "boolean") {
      return <span className="text-amber-700 dark:text-amber-400">{String(value)}</span>;
    }
    if (value === null) return <span className="text-rose-600">null</span>;
    return <span>{JSON.stringify(value)}</span>;
  };

  const statusText =
    activeTab === "decode"
      ? decoded
        ? `Decoded ${String(decoded.header.alg ?? "JWT")}${verifyStatus.state === "valid" ? " · Signature verified" : verifyStatus.state === "invalid" ? " · Signature INVALID" : ""}`
        : token.trim()
          ? "Invalid JWT format"
          : "Paste a JWT token to inspect"
      : signedToken
        ? `Signed ${signAlg} token ready`
        : "Configure payload and secret to sign";

  return (
    <ToolPageShell
      toolId="jwt-decoder"
      statusText={statusText}
      toolState={
        activeTab === "decode"
          ? verifyStatus.state === "invalid" || (token.trim() && !decoded)
            ? "error"
            : decoded
              ? "ready"
              : "idle"
          : signError
            ? "error"
            : signedToken
              ? "ready"
              : "idle"
      }
      howItWorks={HOW_IT_WORKS}
      faqs={FAQS}
      actions={
        <button
          type="button"
          onClick={() => {
            if (activeTab === "decode") {
              setToken(SAMPLE_TOKEN);
              setVerifyKey(SAMPLE_SECRET);
              setVerifyStatus({ state: "idle", detail: "" });
            } else {
              const now = Math.floor(Date.now() / 1000);
              setSignPayloadText(
                JSON.stringify({ sub: "user_42", name: "Ada Lovelace", role: "admin", iat: now, exp: now + 3600 }, null, 2)
              );
              setSignSecret(SAMPLE_SECRET);
            }
          }}
          className="neo-button inline-flex h-10 items-center gap-1.5 bg-[var(--color-accent)] px-3 text-xs font-bold text-[var(--color-accent-ink)]"
        >
          <ToolIcon name="Sparkles" size={14} />
          <span>Try sample</span>
        </button>
      }
    >
      <StudioTabBar
        tabs={TABS}
        active={activeTab}
        onChange={setActiveTab}
        ariaLabel="JWT Studio modes"
      />

      {activeTab === "decode" && (
        <div className="flex flex-col gap-4">
          <div className="neo-panel overflow-hidden">
            <PanelHeader
              title="Encoded JWT token"
              actions={
                <button
                  type="button"
                  onClick={() => {
                    setToken("");
                    setVerifyStatus({ state: "idle", detail: "" });
                  }}
                  className="neo-button bg-[var(--bg-panel)] px-2.5 py-1 text-xs font-bold"
                >
                  Clear
                </button>
              }
            />
            <label htmlFor="jwt-input" className="sr-only">
              Paste JWT token
            </label>
            <textarea
              id="jwt-input"
              rows={4}
              spellCheck={false}
              value={token}
              onChange={(e) => {
                setToken(e.target.value);
                setVerifyStatus({ state: "idle", detail: "" });
              }}
              placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
              className="block w-full resize-y bg-[var(--bg-panel)] p-4 font-mono text-xs leading-6 text-[var(--text-main)] focus:outline-none"
            />
          </div>

          {token.trim() && !decoded && (
            <div role="alert" className="border-[3px] border-[var(--border-main)] bg-rose-50 p-4 text-xs font-bold text-rose-900 dark:bg-rose-950/50 dark:text-rose-100">
              Invalid JWT token. A valid JWT contains three base64url-encoded segments separated by dots.
            </div>
          )}

          {decoded && (
            <>
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className="neo-panel overflow-hidden">
                  <PanelHeader
                    title="Header"
                    subtitle={`alg: ${String(decoded.header.alg ?? "unknown")}`}
                    actions={
                      <CopyButton
                        text={JSON.stringify(decoded.header, null, 2)}
                        copiedKey={copiedKey}
                        onCopy={copy}
                        feedbackKey="header"
                      />
                    }
                  />
                  <div className="p-4 font-mono text-xs leading-6">
                    {"{"}
                    {Object.entries(decoded.header).map(([k, v], i, arr) => (
                      <div key={k} className="pl-4">
                        <span className="font-bold">&quot;{k}&quot;</span>: {renderClaimValue(k, v)}
                        {i < arr.length - 1 ? "," : ""}
                      </div>
                    ))}
                    {"}"}
                  </div>
                </div>

                <div className="neo-panel overflow-hidden">
                  <PanelHeader
                    title="Payload claims"
                    actions={
                      <CopyButton
                        text={JSON.stringify(decoded.payload, null, 2)}
                        copiedKey={copiedKey}
                        onCopy={copy}
                        feedbackKey="payload"
                      />
                    }
                  />
                  <div className="p-4 font-mono text-xs leading-6">
                    {"{"}
                    {Object.entries(decoded.payload).map(([k, v], i, arr) => (
                      <div key={k} className="pl-4 break-all">
                        <span className="font-bold">&quot;{k}&quot;</span>: {renderClaimValue(k, v)}
                        {i < arr.length - 1 ? "," : ""}
                      </div>
                    ))}
                    {"}"}
                  </div>
                </div>
              </div>

              {/* Signature Verification Panel */}
              <div className="neo-panel overflow-hidden">
                <PanelHeader
                  title="Signature verification (Web Crypto)"
                  subtitle={String(decoded.header.alg ?? "unknown")}
                  actions={
                    <CopyButton
                      text={decoded.signature}
                      label="Copy signature"
                      copiedKey={copiedKey}
                      onCopy={copy}
                      feedbackKey="sig"
                    />
                  }
                />
                <div className="flex flex-col gap-3 p-4">
                  <code className="break-all bg-[var(--bg-panel-muted)] p-2.5 font-mono text-xs">
                    {decoded.signature}
                  </code>
                  <label htmlFor="jwt-verify-key" className="text-xs font-bold">
                    Secret (for HS256/384/512) or Public Key PEM / JWK (for RS256/ES256)
                  </label>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <textarea
                      id="jwt-verify-key"
                      rows={2}
                      spellCheck={false}
                      value={verifyKey}
                      onChange={(e) => {
                        setVerifyKey(e.target.value);
                        setVerifyStatus({ state: "idle", detail: "" });
                      }}
                      placeholder="your-256-bit-secret or -----BEGIN PUBLIC KEY-----"
                      className="flex-1 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] p-2.5 font-mono text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => void handleVerify()}
                      className="neo-button shrink-0 bg-[var(--color-accent)] px-5 py-2 text-xs font-bold text-[var(--color-accent-ink)]"
                    >
                      Verify signature
                    </button>
                  </div>
                  {verifyStatus.state !== "idle" && (
                    <div
                      role="status"
                      className={`border-2 border-[var(--border-main)] px-3 py-2 text-xs font-bold ${
                        verifyStatus.state === "valid"
                          ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200"
                          : "bg-rose-100 text-rose-900 dark:bg-rose-950/60 dark:text-rose-200"
                      }`}
                    >
                      {verifyStatus.detail}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {activeTab === "sign" && (
        <div className="flex flex-col gap-4">
          <div className="neo-panel grid grid-cols-1 gap-4 p-4 sm:grid-cols-3">
            <label className="flex flex-col gap-1 text-xs font-bold">
              <span>Algorithm</span>
              <select
                value={signAlg}
                onChange={(e) => setSignAlg(e.target.value as HsAlg)}
                className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 py-2 text-xs font-bold"
              >
                <option value="HS256">HS256 (HMAC SHA-256)</option>
                <option value="HS384">HS384 (HMAC SHA-384)</option>
                <option value="HS512">HS512 (HMAC SHA-512)</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs font-bold sm:col-span-2">
              <span>HMAC Secret Key</span>
              <input
                type="text"
                value={signSecret}
                onChange={(e) => setSignSecret(e.target.value)}
                placeholder="your-256-bit-secret"
                className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 py-2 font-mono text-xs"
              />
            </label>
          </div>

          <div className="neo-panel overflow-hidden">
            <PanelHeader
              title="JSON payload"
              actions={
                <button
                  type="button"
                  onClick={() => void handleSign()}
                  className="neo-button bg-[var(--color-accent)] px-4 py-1.5 text-xs font-bold text-[var(--color-accent-ink)]"
                >
                  Sign JWT
                </button>
              }
            />
            <label htmlFor="jwt-sign-payload" className="sr-only">
              JWT JSON payload
            </label>
            <textarea
              id="jwt-sign-payload"
              rows={9}
              spellCheck={false}
              value={signPayloadText}
              onChange={(e) => setSignPayloadText(e.target.value)}
              className="block w-full resize-y bg-[var(--bg-panel)] p-4 font-mono text-xs leading-6 focus:outline-none"
            />
          </div>

          {signError && (
            <div role="alert" className="border-[3px] border-[var(--border-main)] bg-rose-50 p-3 text-xs font-bold text-rose-900 dark:bg-rose-950/50 dark:text-rose-100">
              {signError}
            </div>
          )}

          {signedToken && (
            <div className="neo-panel overflow-hidden">
              <PanelHeader
                title="Signed JWT token"
                actions={
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setToken(signedToken);
                        setVerifyKey(signSecret);
                        setVerifyStatus({ state: "idle", detail: "" });
                        setActiveTab("decode");
                      }}
                      className="neo-button bg-[var(--bg-panel)] px-3 py-1.5 text-xs font-bold"
                    >
                      Inspect in decoder
                    </button>
                    <CopyButton
                      text={signedToken}
                      copiedKey={copiedKey}
                      onCopy={copy}
                      feedbackKey="signed"
                    />
                  </>
                }
              />
              <code className="block break-all p-4 font-mono text-xs leading-6">
                {signedToken}
              </code>
            </div>
          )}
        </div>
      )}
    </ToolPageShell>
  );
}

export default function JwtDecoderClient() {
  return (
    <Suspense fallback={<div className="p-8 text-sm font-semibold">Loading JWT Studio...</div>}>
      <JwtDecoderInner />
    </Suspense>
  );
}
