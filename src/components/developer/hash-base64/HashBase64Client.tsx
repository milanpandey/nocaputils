"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import ToolPageShell from "@/components/ToolPageShell";
import ToolIcon from "@/components/ui/ToolIcon";
import UploadIconButton from "@/components/ui/UploadIconButton";
import { useWebMCP } from "@/hooks/useWebMCP";
import { useHandoffFiles } from "@/hooks/useHandoffFiles";
import { createAgentFileLoadTool } from "@/lib/agentFileHelper";
import { formatFileSize } from "@/lib/formatters";
import {
  CopyButton,
  PanelHeader,
  StudioTabBar,
  escapeHtml,
  unescapeHtml,
  useCopyFeedback,
  type TabOption,
} from "@/components/developer/_shared/DeveloperUI";

type HashTab = "hash" | "file" | "encode" | "ids";
type HashAlgo = "SHA-1" | "SHA-256" | "SHA-384" | "SHA-512";
type EncodeMode = "base64" | "base32" | "url" | "hex" | "html";
type IdKind = "uuidv4" | "uuidv7" | "nanoid";

const ALGOS: HashAlgo[] = ["SHA-1", "SHA-256", "SHA-384", "SHA-512"];

const TABS: TabOption<HashTab>[] = [
  { id: "hash", label: "Text & HMAC Hash", icon: "Hash" },
  { id: "file", label: "File Checksum", icon: "FileCheck" },
  { id: "encode", label: "Encode / Decode", icon: "RefreshCw" },
  { id: "ids", label: "UUID v4/v7 & NanoID", icon: "Sparkles" },
];

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

async function digestBuffer(algo: HashAlgo, buffer: ArrayBuffer, hmacSecret?: string): Promise<string> {
  if (hmacSecret) {
    const key = await crypto.subtle.importKey(
      "raw",
      toArrayBuffer(new TextEncoder().encode(hmacSecret)),
      { name: "HMAC", hash: { name: algo } },
      false,
      ["sign"]
    );
    const sig = await crypto.subtle.sign("HMAC", key, buffer);
    return bytesToHex(new Uint8Array(sig));
  }
  const digest = await crypto.subtle.digest(algo, buffer);
  return bytesToHex(new Uint8Array(digest));
}

// ─── Base64 / Base32 / Hex Helpers ───────────────────────────────────────────
function base64Encode(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function base64Decode(text: string): string {
  try {
    const binary = atob(text.replace(/\s+/g, ""));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  } catch {
    return "Error: Invalid Base64 input.";
  }
}

const B32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function base32Encode(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bits = 0;
  let value = 0;
  let output = "";
  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      output += B32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += B32_ALPHABET[(value << (5 - bits)) & 31];
  }
  while (output.length % 8 !== 0) output += "=";
  return output;
}

function base32Decode(raw: string): string {
  const cleaned = raw.toUpperCase().replace(/[\s=]+/g, "");
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of cleaned) {
    const idx = B32_ALPHABET.indexOf(ch);
    if (idx === -1) return `Error: Invalid Base32 character "${ch}".`;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return new TextDecoder().decode(new Uint8Array(out));
}

function toHex(text: string): string {
  return Array.from(new TextEncoder().encode(text))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join(" ");
}

function fromHex(hex: string): string {
  const cleaned = hex.replace(/\s+/g, "");
  if (!cleaned) return "";
  if (!/^[0-9a-fA-F]+$/.test(cleaned) || cleaned.length % 2 !== 0) {
    return "Error: Enter an even number of valid hex characters.";
  }
  const bytes = new Uint8Array(cleaned.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(cleaned.slice(i * 2, i * 2 + 2), 16);
  }
  return new TextDecoder().decode(bytes);
}

// ─── UUID v7 (RFC 9562) & NanoID ─────────────────────────────────────────────
function generateUuidV7(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const ts = BigInt(Date.now());
  bytes[0] = Number((ts >> BigInt(40)) & BigInt(0xff));
  bytes[1] = Number((ts >> BigInt(32)) & BigInt(0xff));
  bytes[2] = Number((ts >> BigInt(24)) & BigInt(0xff));
  bytes[3] = Number((ts >> BigInt(16)) & BigInt(0xff));
  bytes[4] = Number((ts >> BigInt(8)) & BigInt(0xff));
  bytes[5] = Number(ts & BigInt(0xff));
  bytes[6] = (bytes[6] & 0x0f) | 0x70; // version 7
  bytes[8] = (bytes[8] & 0x3f) | 0x80; // variant RFC 4122
  const hex = bytesToHex(bytes);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const NANOID_ALPHABET = "ModuleSymbhasOwnPr-0123456789ABCDEFGHNRVfgctiUvz_KqYTJkLxpZXIjQW";

function generateNanoId(size = 21): string {
  const bytes = new Uint8Array(size);
  crypto.getRandomValues(bytes);
  let id = "";
  for (let i = 0; i < size; i++) {
    id += NANOID_ALPHABET[bytes[i] & 63];
  }
  return id;
}

const HOW_IT_WORKS = [
  "Text & HMAC Hash computes SHA-1, SHA-256, SHA-384, and SHA-512 digests locally via Web Crypto, with an optional HMAC secret key toggle.",
  "File Checksum hashes any dropped local file and verifies it directly against an expected checksum string to detect tampering or corruption.",
  "Encode / Decode converts UTF-8 text cleanly across Base64, Base32 (RFC 4648), URL percent-encoding, Hex, and HTML Entities.",
  "UUID v4/v7 & NanoID generates cryptographically random v4 IDs, RFC 9562 time-ordered v7 IDs, and customizable NanoIDs.",
];

const FAQS = [
  {
    question: "How is UUID v7 different from UUID v4?",
    answer:
      "UUID v7 embeds a 48-bit Unix millisecond timestamp in the leading bits so IDs sort chronologically in B-tree database indexes, reducing index fragmentation compared to fully random UUID v4.",
  },
  {
    question: "Are my files uploaded when verifying a checksum?",
    answer:
      "No. File digests are computed strictly in browser memory using crypto.subtle.digest with zero network requests.",
  },
  {
    question: "Does HMAC hashing support arbitrary UTF-8 secrets?",
    answer:
      "Yes. Both the message and secret key are UTF-8 encoded via TextEncoder before signing with HMAC-SHA-1/256/384/512.",
  },
];

function HashBase64Inner() {
  const searchParams = useSearchParams();
  const initialTab = searchParams.get("tab") as HashTab | null;
  const validTab = initialTab && TABS.some((t) => t.id === initialTab) ? initialTab : "hash";

  const [activeTab, setActiveTab] = useState<HashTab>(validTab);
  const { copiedKey, copy } = useCopyFeedback();

  // Hash tab state
  const [hashInput, setHashInput] = useState("nocaputils — zero uploads, 100% local");
  const [useHmac, setUseHmac] = useState(false);
  const [hmacSecret, setHmacSecret] = useState("my-webhook-secret");
  const [textHashes, setTextHashes] = useState<Record<HashAlgo, string> | null>(null);

  // File checksum tab state
  const [checksumFile, setChecksumFile] = useState<File | null>(null);
  const [fileHashes, setFileHashes] = useState<Record<HashAlgo, string> | null>(null);
  const [expectedHash, setExpectedHash] = useState("");
  const [hashingFile, setHashingFile] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Encode tab state
  const [encodeInput, setEncodeInput] = useState("Hello <NoCapUtils> & world!");
  const [encodeMode, setEncodeMode] = useState<EncodeMode>("base64");
  const [encodeDir, setEncodeDir] = useState<"encode" | "decode">("encode");

  // IDs tab state
  const [idKind, setIdKind] = useState<IdKind>("uuidv7");
  const [idCount, setIdCount] = useState(5);
  const [nanoLen, setNanoLen] = useState(21);
  const [ids, setIds] = useState<string[]>([]);

  useEffect(() => {
    const param = searchParams.get("tab") as HashTab | null;
    if (param && TABS.some((t) => t.id === param)) setActiveTab(param);
  }, [searchParams]);

  // Compute text / HMAC hashes
  useEffect(() => {
    if (!hashInput) return;
    let cancelled = false;
    const data = toArrayBuffer(new TextEncoder().encode(hashInput));
    const secret = useHmac && hmacSecret ? hmacSecret : undefined;
    Promise.all(ALGOS.map(async (algo) => [algo, await digestBuffer(algo, data, secret)] as const)).then(
      (entries) => {
        if (!cancelled) {
          setTextHashes(Object.fromEntries(entries) as Record<HashAlgo, string>);
        }
      }
    );
    return () => {
      cancelled = true;
    };
  }, [hashInput, useHmac, hmacSecret]);

  const hashFile = useCallback(async (file: File) => {
    setChecksumFile(file);
    setHashingFile(true);
    setFileHashes(null);
    setActiveTab("file");
    try {
      const buf = await file.arrayBuffer();
      const entries = await Promise.all(
        ALGOS.map(async (algo) => [algo, await digestBuffer(algo, buf)] as const)
      );
      setFileHashes(Object.fromEntries(entries) as Record<HashAlgo, string>);
    } finally {
      setHashingFile(false);
    }
  }, []);

  useHandoffFiles((files) => {
    if (files[0]) void hashFile(files[0]);
  });

  const expectedNormalized = expectedHash.trim().toLowerCase().replace(/\s+/g, "");
  const matchedAlgo = useMemo(() => {
    if (!fileHashes || !expectedNormalized) return null;
    return ALGOS.find((a) => fileHashes[a].toLowerCase() === expectedNormalized) ?? null;
  }, [fileHashes, expectedNormalized]);

  const encodeOutput = useMemo(() => {
    if (!encodeInput) return "";
    try {
      if (encodeMode === "base64") {
        return encodeDir === "encode" ? base64Encode(encodeInput) : base64Decode(encodeInput);
      }
      if (encodeMode === "base32") {
        return encodeDir === "encode" ? base32Encode(encodeInput) : base32Decode(encodeInput);
      }
      if (encodeMode === "url") {
        return encodeDir === "encode"
          ? encodeURIComponent(encodeInput)
          : decodeURIComponent(encodeInput);
      }
      if (encodeMode === "hex") {
        return encodeDir === "encode" ? toHex(encodeInput) : fromHex(encodeInput);
      }
      return encodeDir === "encode" ? escapeHtml(encodeInput) : unescapeHtml(encodeInput);
    } catch {
      return "Error: Could not transform input with selected mode.";
    }
  }, [encodeInput, encodeMode, encodeDir]);

  const generateIds = useCallback(() => {
    const out: string[] = [];
    for (let i = 0; i < idCount; i++) {
      if (idKind === "uuidv4") out.push(crypto.randomUUID());
      else if (idKind === "uuidv7") out.push(generateUuidV7());
      else out.push(generateNanoId(nanoLen));
    }
    setIds(out);
  }, [idKind, idCount, nanoLen]);

  const mcpTools = useMemo(
    () => [
      createAgentFileLoadTool(
        async (files) => {
          if (files[0]) await hashFile(files[0]);
        },
        { description: "Load a local file to compute SHA-1/256/384/512 checksums." }
      ),
      {
        name: "hash_text",
        description: "Compute SHA-256 (or HMAC-SHA-256) hex digest for text.",
        inputSchema: {
          type: "object",
          properties: {
            text: { type: "string" },
            algo: { type: "string", enum: ALGOS },
            hmacSecret: { type: "string" },
          },
          required: ["text"],
        },
        execute: async (args: Record<string, unknown>) => {
          const text = String(args.text ?? "");
          const algo = (args.algo as HashAlgo) || "SHA-256";
          const secret = typeof args.hmacSecret === "string" && args.hmacSecret ? args.hmacSecret : undefined;
          setHashInput(text);
          if (secret) {
            setUseHmac(true);
            setHmacSecret(secret);
          }
          setActiveTab("hash");
          return digestBuffer(algo, toArrayBuffer(new TextEncoder().encode(text)), secret);
        },
      },
      {
        name: "generate_ids",
        description: "Generate UUID v4, UUID v7 (time-ordered), or NanoID values.",
        inputSchema: {
          type: "object",
          properties: {
            kind: { type: "string", enum: ["uuidv4", "uuidv7", "nanoid"] },
            count: { type: "number" },
          },
        },
        execute: (args: Record<string, unknown>) => {
          const kind = (args.kind as IdKind) || "uuidv7";
          const count = Math.max(1, Math.min(100, Number(args.count ?? 5)));
          const generated = Array.from({ length: count }, () =>
            kind === "uuidv4" ? crypto.randomUUID() : kind === "uuidv7" ? generateUuidV7() : generateNanoId(nanoLen)
          );
          setIdKind(kind);
          setIdCount(count);
          setIds(generated);
          setActiveTab("ids");
          return generated.join("\n");
        },
      },
    ],
    [hashFile, nanoLen]
  );
  useWebMCP(mcpTools);

  const visibleTextHashes = hashInput ? textHashes : null;

  const statusText =
    activeTab === "hash"
      ? `${useHmac && hmacSecret ? "HMAC mode active" : "Digest mode"} · ${hashInput.length} chars`
      : activeTab === "file"
        ? checksumFile
          ? `${checksumFile.name} (${formatFileSize(checksumFile.size)})${
              expectedNormalized
                ? matchedAlgo
                  ? ` · MATCH (${matchedAlgo})`
                  : " · NO MATCH"
                : ""
            }`
          : "Drop a file to compute checksums"
        : activeTab === "encode"
          ? `${encodeMode.toUpperCase()} ${encodeDir} ready`
          : `${ids.length} ${idKind} value(s) generated`;

  return (
    <ToolPageShell
      toolId="hash-base64"
      statusText={statusText}
      toolState={
        activeTab === "file" && expectedNormalized && fileHashes && !matchedAlgo
          ? "error"
          : "ready"
      }
      howItWorks={HOW_IT_WORKS}
      faqs={FAQS}
      actions={
        <button
          type="button"
          onClick={() => {
            if (activeTab === "hash") setHashInput("nocaputils — zero uploads, 100% local");
            else if (activeTab === "encode") setEncodeInput("Hello <NoCapUtils> & world!");
            else if (activeTab === "ids") generateIds();
            else fileInputRef.current?.click();
          }}
          className="neo-button inline-flex h-10 items-center gap-1.5 bg-[var(--color-accent)] px-3 text-xs font-bold text-[var(--color-accent-ink)]"
        >
          <ToolIcon name="Sparkles" size={14} />
          <span>
            {activeTab === "ids"
              ? "Generate IDs"
              : activeTab === "file"
                ? "Pick file"
                : "Try sample"}
          </span>
        </button>
      }
    >
      <StudioTabBar
        tabs={TABS}
        active={activeTab}
        onChange={setActiveTab}
        ariaLabel="Hash and encoding modes"
      />

      {/* Hash & HMAC Tab */}
      {activeTab === "hash" && (
        <div className="flex flex-col gap-4">
          <div className="neo-panel p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <label htmlFor="hash-input" className="text-xs font-bold">
                Input text
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold">
                <input
                  type="checkbox"
                  checked={useHmac}
                  onChange={(e) => setUseHmac(e.target.checked)}
                  className="h-4 w-4 accent-black dark:accent-yellow-300"
                />
                <span>Use HMAC secret key</span>
              </label>
            </div>
            <textarea
              id="hash-input"
              rows={4}
              spellCheck={false}
              value={hashInput}
              onChange={(e) => setHashInput(e.target.value)}
              placeholder="Enter text to hash..."
              className="block w-full resize-y border-2 border-[var(--border-main)] bg-[var(--bg-panel)] p-3 font-mono text-xs leading-6"
            />
            {useHmac && (
              <label className="mt-3 flex flex-col gap-1 text-xs font-bold">
                <span>HMAC Secret</span>
                <input
                  type="text"
                  value={hmacSecret}
                  onChange={(e) => setHmacSecret(e.target.value)}
                  placeholder="Enter shared secret key..."
                  className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 py-2 font-mono text-xs"
                />
              </label>
            )}
          </div>

          {visibleTextHashes && (
            <div className="grid grid-cols-1 gap-3">
              {ALGOS.map((algo) => (
                <div key={algo} className="neo-panel overflow-hidden">
                  <PanelHeader
                    title={useHmac && hmacSecret ? `HMAC-${algo}` : algo}
                    subtitle={`${visibleTextHashes[algo].length * 4} bits`}
                    actions={
                      <CopyButton
                        text={visibleTextHashes[algo]}
                        copiedKey={copiedKey}
                        onCopy={copy}
                        feedbackKey={`txt-${algo}`}
                      />
                    }
                  />
                  <code className="block break-all p-4 font-mono text-xs leading-6 tabular-nums">
                    {visibleTextHashes[algo]}
                  </code>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* File Checksum Tab */}
      {activeTab === "file" && (
        <div className="flex flex-col gap-4">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              if (e.dataTransfer.files[0]) void hashFile(e.dataTransfer.files[0]);
            }}
            data-drag-active={dragActive}
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            className="neo-dropzone flex cursor-pointer flex-col items-center justify-center gap-2 px-6 py-10 text-center"
          >
            <UploadIconButton as="span" className="mb-2" />
            <span className="text-sm font-bold">
              {hashingFile
                ? "Computing SHA-1/256/384/512 checksums..."
                : checksumFile
                  ? `${checksumFile.name} (${formatFileSize(checksumFile.size)}) — click or drop to replace`
                  : "Drop any file here or click to verify checksums locally"}
            </span>
            <input
              ref={fileInputRef}
              type="file"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.[0]) void hashFile(e.target.files[0]);
                e.target.value = "";
              }}
            />
          </div>

          <div className="neo-panel p-4">
            <label htmlFor="expected-checksum" className="mb-2 block text-xs font-bold">
              Expected checksum (optional — auto-matches SHA-1, SHA-256, SHA-384, or SHA-512)
            </label>
            <input
              id="expected-checksum"
              type="text"
              spellCheck={false}
              value={expectedHash}
              onChange={(e) => setExpectedHash(e.target.value)}
              placeholder="Paste expected hex digest here..."
              className="w-full border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 py-2 font-mono text-xs"
            />
            {expectedNormalized && fileHashes && (
              <div
                role="status"
                className={`mt-3 border-2 border-[var(--border-main)] px-3 py-2 text-xs font-bold ${
                  matchedAlgo
                    ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200"
                    : "bg-rose-100 text-rose-900 dark:bg-rose-950/60 dark:text-rose-200"
                }`}
              >
                {matchedAlgo
                  ? `VERIFIED MATCH — Exact match against ${matchedAlgo}.`
                  : "MISMATCH — Provided digest does not match any computed hash."}
              </div>
            )}
          </div>

          {fileHashes && (
            <div className="grid grid-cols-1 gap-3">
              {ALGOS.map((algo) => {
                const isMatch = matchedAlgo === algo;
                return (
                  <div
                    key={algo}
                    className={`neo-panel overflow-hidden ${isMatch ? "ring-4 ring-emerald-500" : ""}`}
                  >
                    <PanelHeader
                      title={isMatch ? `${algo} — MATCH` : algo}
                      actions={
                        <CopyButton
                          text={fileHashes[algo]}
                          copiedKey={copiedKey}
                          onCopy={copy}
                          feedbackKey={`file-${algo}`}
                        />
                      }
                    />
                    <code className="block break-all p-4 font-mono text-xs leading-6 tabular-nums">
                      {fileHashes[algo]}
                    </code>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Encode / Decode Tab */}
      {activeTab === "encode" && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: "base64", label: "Base64" },
                { id: "base32", label: "Base32" },
                { id: "url", label: "URL" },
                { id: "hex", label: "Hex" },
                { id: "html", label: "HTML Entities" },
              ] as { id: EncodeMode; label: string }[]
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={encodeMode === m.id}
                onClick={() => setEncodeMode(m.id)}
                className={`neo-button px-3 py-1.5 text-xs font-bold ${
                  encodeMode === m.id
                    ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                    : "bg-[var(--bg-panel)] text-[var(--text-main)]"
                }`}
              >
                {m.label}
              </button>
            ))}
            <span className="mx-1 h-5 w-px bg-black/25 dark:bg-white/25" />
            {(["encode", "decode"] as const).map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={encodeDir === d}
                onClick={() => setEncodeDir(d)}
                className={`neo-button px-3 py-1.5 text-xs font-bold capitalize ${
                  encodeDir === d
                    ? "bg-[var(--text-main)] text-[var(--bg-panel)]"
                    : "bg-[var(--bg-panel)] text-[var(--text-main)]"
                }`}
              >
                {d}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="neo-panel overflow-hidden">
              <PanelHeader title="Input" />
              <label htmlFor="encode-input" className="sr-only">
                Input text to encode or decode
              </label>
              <textarea
                id="encode-input"
                rows={8}
                spellCheck={false}
                value={encodeInput}
                onChange={(e) => setEncodeInput(e.target.value)}
                className="block w-full resize-y bg-[var(--bg-panel)] p-4 font-mono text-xs leading-6 focus:outline-none"
              />
            </div>

            <div className="neo-panel overflow-hidden">
              <PanelHeader
                title={`${encodeDir === "encode" ? "Encoded" : "Decoded"} (${encodeMode})`}
                actions={
                  <CopyButton text={encodeOutput} copiedKey={copiedKey} onCopy={copy} feedbackKey="enc" />
                }
              />
              <pre className="min-h-[12rem] overflow-auto whitespace-pre-wrap break-all bg-[var(--bg-panel)] p-4 font-mono text-xs leading-6">
                {encodeOutput}
              </pre>
            </div>
          </div>
        </div>
      )}

      {/* IDs Tab */}
      {activeTab === "ids" && (
        <div className="flex flex-col gap-4">
          <div className="neo-panel flex flex-wrap items-end gap-4 p-4">
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: "uuidv7", label: "UUID v7 (time-ordered)" },
                  { id: "uuidv4", label: "UUID v4 (random)" },
                  { id: "nanoid", label: "NanoID" },
                ] as { id: IdKind; label: string }[]
              ).map((k) => (
                <button
                  key={k.id}
                  type="button"
                  aria-pressed={idKind === k.id}
                  onClick={() => setIdKind(k.id)}
                  className={`neo-button px-3 py-2 text-xs font-bold ${
                    idKind === k.id
                      ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                      : "bg-[var(--bg-panel)] text-[var(--text-main)]"
                  }`}
                >
                  {k.label}
                </button>
              ))}
            </div>

            <label className="flex flex-col gap-1 text-xs font-bold">
              <span>Count (1–100)</span>
              <input
                type="number"
                min={1}
                max={100}
                value={idCount}
                onChange={(e) => setIdCount(Math.max(1, Math.min(100, Number(e.target.value) || 1)))}
                className="w-20 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 py-1.5 font-mono text-xs tabular-nums"
              />
            </label>

            {idKind === "nanoid" && (
              <label className="flex flex-col gap-1 text-xs font-bold">
                <span>Length (8–64)</span>
                <input
                  type="number"
                  min={8}
                  max={64}
                  value={nanoLen}
                  onChange={(e) => setNanoLen(Math.max(8, Math.min(64, Number(e.target.value) || 21)))}
                  className="w-20 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 py-1.5 font-mono text-xs tabular-nums"
                />
              </label>
            )}

            <button
              type="button"
              onClick={generateIds}
              className="neo-button bg-[var(--color-accent)] px-5 py-2 text-xs font-bold text-[var(--color-accent-ink)]"
            >
              Generate
            </button>
          </div>

          {ids.length > 0 && (
            <div className="neo-panel overflow-hidden">
              <PanelHeader
                title={`Generated ${idKind} list`}
                subtitle={`${ids.length} item(s)`}
                actions={
                  <CopyButton
                    text={ids.join("\n")}
                    label="Copy all"
                    copiedKey={copiedKey}
                    onCopy={copy}
                    feedbackKey="ids-all"
                  />
                }
              />
              <div className="divide-y divide-black/10">
                {ids.map((id, idx) => (
                  <div key={`${id}-${idx}`} className="flex items-center justify-between gap-3 px-4 py-2.5">
                    <code className="break-all font-mono text-xs font-bold tabular-nums">{id}</code>
                    <CopyButton
                      text={id}
                      copiedKey={copiedKey}
                      onCopy={copy}
                      feedbackKey={`id-${idx}`}
                      className="px-2.5 py-1 text-[11px]"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </ToolPageShell>
  );
}

export default function HashBase64Client() {
  return (
    <Suspense fallback={<div className="p-8 text-sm font-semibold">Loading Hash Studio...</div>}>
      <HashBase64Inner />
    </Suspense>
  );
}
