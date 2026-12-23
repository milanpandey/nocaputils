"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import ToolPageShell from "@/components/ToolPageShell";
import ToolIcon from "@/components/ui/ToolIcon";
import UploadIconButton from "@/components/ui/UploadIconButton";
import { useHandoffFiles } from "@/hooks/useHandoffFiles";
import { triggerBlobDownload } from "@/lib/download";
import { formatFileSize } from "@/lib/formatters";
import { useWebMCP } from "@/hooks/useWebMCP";
import { createAgentFileLoadTool } from "@/lib/agentFileHelper";

type VaultMode = "file" | "text";
type VaultAction = "encrypt" | "decrypt";

const MAGIC = new Uint8Array([0x4e, 0x43, 0x41, 0x50]); // "NCAP"
const FORMAT_VERSION = 0x01;
const SALT_LEN = 16;
const IV_LEN = 12;
const PBKDF2_ITERATIONS = 600_000;
const TEXT_PREFIX = "NCAP1:";

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(input: string): Uint8Array<ArrayBuffer> {
  const cleaned = input.replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
  const padded = cleaned + "=".repeat((4 - (cleaned.length % 4)) % 4);
  const binary = atob(padded);
  const buf = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveAesKey(
  password: string,
  salt: Uint8Array<ArrayBuffer>
): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: "SHA-256",
    },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

async function encryptFileBytes(
  fileBytes: Uint8Array<ArrayBuffer>,
  filename: string,
  password: string
): Promise<Uint8Array<ArrayBuffer>> {
  const salt = new Uint8Array(new ArrayBuffer(SALT_LEN));
  const iv = new Uint8Array(new ArrayBuffer(IV_LEN));
  crypto.getRandomValues(salt);
  crypto.getRandomValues(iv);

  const key = await deriveAesKey(password, salt);
  const nameBytes = new TextEncoder().encode(filename || "secret.bin");
  if (nameBytes.length > 65535) {
    throw new Error("Filename is too long to encode in the NCAP header.");
  }

  const ciphertextBuf = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    fileBytes
  );
  const ciphertext = new Uint8Array(ciphertextBuf);

  const headerLen = MAGIC.length + 1 + SALT_LEN + IV_LEN + 2 + nameBytes.length;
  const outputBuf = new ArrayBuffer(headerLen + ciphertext.length);
  const output = new Uint8Array(outputBuf);
  const view = new DataView(outputBuf);

  let offset = 0;
  output.set(MAGIC, offset);
  offset += MAGIC.length;
  output[offset++] = FORMAT_VERSION;
  output.set(salt, offset);
  offset += SALT_LEN;
  output.set(iv, offset);
  offset += IV_LEN;
  view.setUint16(offset, nameBytes.length, false); // big-endian
  offset += 2;
  output.set(nameBytes, offset);
  offset += nameBytes.length;
  output.set(ciphertext, offset);

  return output;
}

async function decryptFileBytes(
  envelope: Uint8Array<ArrayBuffer>,
  password: string
): Promise<{ filename: string; plaintext: Uint8Array<ArrayBuffer> }> {
  const minHeader = MAGIC.length + 1 + SALT_LEN + IV_LEN + 2;
  if (envelope.length < minHeader + 16) {
    throw new Error("File is too small or not a valid .ncap encrypted vault.");
  }

  for (let i = 0; i < MAGIC.length; i++) {
    if (envelope[i] !== MAGIC[i]) {
      throw new Error("Invalid magic header. Expected a .ncap file created by Encryption Vault.");
    }
  }

  const version = envelope[MAGIC.length];
  if (version !== FORMAT_VERSION) {
    throw new Error(`Unsupported NCAP format version: 0x${version.toString(16).padStart(2, "0")}.`);
  }

  let offset = MAGIC.length + 1;
  const salt = new Uint8Array(envelope.slice(offset, offset + SALT_LEN));
  offset += SALT_LEN;
  const iv = new Uint8Array(envelope.slice(offset, offset + IV_LEN));
  offset += IV_LEN;

  const view = new DataView(envelope.buffer, envelope.byteOffset, envelope.byteLength);
  const nameLen = view.getUint16(offset, false);
  offset += 2;

  if (envelope.length < offset + nameLen + 16) {
    throw new Error("Corrupted .ncap header: filename length exceeds file size.");
  }

  const filename = new TextDecoder().decode(envelope.subarray(offset, offset + nameLen)) || "decrypted.bin";
  offset += nameLen;

  const ciphertext = envelope.slice(offset);
  const key = await deriveAesKey(password, salt);

  try {
    const plainBuf = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv },
      key,
      ciphertext
    );
    return { filename, plaintext: new Uint8Array(plainBuf) };
  } catch {
    throw new Error("Decryption failed. Incorrect password or tampered ciphertext.");
  }
}

async function encryptTextPayload(text: string, password: string): Promise<string> {
  const salt = new Uint8Array(new ArrayBuffer(SALT_LEN));
  const iv = new Uint8Array(new ArrayBuffer(IV_LEN));
  crypto.getRandomValues(salt);
  crypto.getRandomValues(iv);

  const key = await deriveAesKey(password, salt);
  const cipherBuf = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(text)
  );
  const cipher = new Uint8Array(cipherBuf);
  const combined = new Uint8Array(SALT_LEN + IV_LEN + cipher.length);
  combined.set(salt, 0);
  combined.set(iv, SALT_LEN);
  combined.set(cipher, SALT_LEN + IV_LEN);

  return `${TEXT_PREFIX}${toBase64Url(combined)}`;
}

async function decryptTextPayload(envelope: string, password: string): Promise<string> {
  const trimmed = envelope.trim();
  if (!trimmed.startsWith(TEXT_PREFIX)) {
    throw new Error("Invalid text envelope. Expected text starting with \"NCAP1:\".");
  }
  let combined: Uint8Array<ArrayBuffer>;
  try {
    combined = fromBase64Url(trimmed.slice(TEXT_PREFIX.length));
  } catch {
    throw new Error("Malformed Base64URL payload in text envelope.");
  }
  if (combined.length < SALT_LEN + IV_LEN + 16) {
    throw new Error("Truncated encrypted payload.");
  }
  const salt = new Uint8Array(combined.slice(0, SALT_LEN));
  const iv = new Uint8Array(combined.slice(SALT_LEN, SALT_LEN + IV_LEN));
  const cipher = combined.slice(SALT_LEN + IV_LEN);
  const key = await deriveAesKey(password, salt);
  try {
    const plainBuf = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv },
      key,
      cipher
    );
    return new TextDecoder().decode(plainBuf);
  } catch {
    throw new Error("Decryption failed. Incorrect password or tampered ciphertext.");
  }
}

function QueryParamSync({
  onInit,
}: {
  onInit: (mode: VaultMode | null, action: VaultAction | null) => void;
}) {
  const searchParams = useSearchParams();
  const appliedRef = useRef(false);

  useEffect(() => {
    if (appliedRef.current) return;
    appliedRef.current = true;
    const m = searchParams.get("mode");
    const a = searchParams.get("action");
    const mode: VaultMode | null = m === "file" || m === "text" ? m : null;
    const action: VaultAction | null = a === "encrypt" || a === "decrypt" ? a : null;
    if (mode || action) onInit(mode, action);
  }, [searchParams, onInit]);

  return null;
}

const HOW_IT_WORKS = [
  "Choose File mode to lock any document into a portable .ncap container, or Text mode to seal secrets inside a URL-safe NCAP1: envelope.",
  "Enter a strong passphrase. Your browser derives a 256-bit key using PBKDF2-SHA-256 with 600,000 iterations and a random 16-byte salt.",
  "AES-256-GCM authenticates and encrypts the payload with a fresh 12-byte IV, storing the original filename inside the NCAP v1 binary header.",
  "Decrypting verifies the GCM authentication tag first, guaranteeing wrong passwords or tampered bytes fail loudly with zero partial output.",
];

const FAQS = [
  {
    question: "Can I recover my file if I forget the password?",
    answer:
      "No. Encryption happens entirely in your browser with zero keys stored or sent anywhere. Without the exact password, AES-256-GCM decryption is mathematically infeasible.",
  },
  {
    question: "What is inside the .ncap binary format?",
    answer:
      "A 4-byte ASCII magic header (NCAP), 1-byte version (0x01), 16-byte salt, 12-byte IV, 2-byte big-endian filename length, UTF-8 filename bytes, and the AES-GCM ciphertext plus 16-byte authentication tag.",
  },
  {
    question: "Why 600,000 PBKDF2 iterations?",
    answer:
      "600,000 iterations of PBKDF2-HMAC-SHA-256 aligns with OWASP recommendations to dramatically slow down offline brute-force cracking while remaining fast on modern CPUs.",
  },
];

export default function EncryptionVaultClient() {
  const [mode, setMode] = useState<VaultMode>("file");
  const [action, setAction] = useState<VaultAction>("encrypt");
  const [file, setFile] = useState<File | null>(null);
  const [textInput, setTextInput] = useState("");
  const [textOutput, setTextOutput] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultInfo, setResultInfo] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [statusText, setStatusText] = useState("Ready · Web Crypto PBKDF2 (600k) + AES-256-GCM");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleQueryInit = useCallback((m: VaultMode | null, a: VaultAction | null) => {
    if (m) setMode(m);
    if (a) setAction(a);
  }, []);

  const loadFiles = useCallback((files: File[]) => {
    const first = files[0];
    if (!first) return;
    setFile(first);
    setMode("file");
    setError(null);
    setResultInfo(null);
    if (first.name.toLowerCase().endsWith(".ncap")) {
      setAction("decrypt");
      setStatusText(`Loaded encrypted vault ${first.name} (${formatFileSize(first.size)})`);
    } else {
      setAction("encrypt");
      setStatusText(`Loaded ${first.name} (${formatFileSize(first.size)}) ready to encrypt`);
    }
  }, []);

  useHandoffFiles((handed) => {
    loadFiles(handed);
  });

  const handleProcess = useCallback(async () => {
    setError(null);
    setResultInfo(null);

    if (!password) {
      setError("Enter a password to continue.");
      return;
    }
    if (action === "encrypt" && confirmPassword && confirmPassword !== password) {
      setError("Passwords do not match.");
      return;
    }

    if (mode === "file") {
      if (!file) {
        setError("Select or drop a file first.");
        return;
      }
      setIsBusy(true);
      setStatusText(
        action === "encrypt"
          ? `Deriving AES-256 key (600,000 PBKDF2 iterations) and encrypting ${file.name}...`
          : `Deriving AES-256 key and authenticating ${file.name}...`
      );
      try {
        const raw = new Uint8Array(await file.arrayBuffer());
        if (action === "encrypt") {
          const encrypted = await encryptFileBytes(raw, file.name, password);
          const outName = `${file.name}.ncap`;
          triggerBlobDownload(new Blob([encrypted], { type: "application/octet-stream" }), outName);
          const msg = `Encrypted ${file.name} -> ${outName} (${formatFileSize(encrypted.length)}). Original filename stored inside NCAP v1 header.`;
          setResultInfo(msg);
          setStatusText(`Encrypted ${outName} (${formatFileSize(encrypted.length)})`);
        } else {
          const { filename, plaintext } = await decryptFileBytes(raw, password);
          triggerBlobDownload(new Blob([plaintext], { type: "application/octet-stream" }), filename);
          const msg = `Verified GCM tag and restored ${filename} (${formatFileSize(plaintext.length)}).`;
          setResultInfo(msg);
          setStatusText(`Decrypted ${filename} (${formatFileSize(plaintext.length)})`);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Cryptographic operation failed.";
        setError(msg);
        setStatusText("Operation failed — verify password or file integrity.");
      } finally {
        setIsBusy(false);
      }
      return;
    }

    // Text mode
    if (!textInput.trim()) {
      setError(action === "encrypt" ? "Enter plaintext to encrypt." : "Paste an NCAP1: envelope to decrypt.");
      return;
    }
    setIsBusy(true);
    setStatusText(
      action === "encrypt"
        ? "Deriving AES-256 key and encrypting text..."
        : "Deriving AES-256 key and decrypting NCAP1: envelope..."
    );
    try {
      if (action === "encrypt") {
        const sealed = await encryptTextPayload(textInput, password);
        setTextOutput(sealed);
        setResultInfo(`Sealed ${textInput.length} characters into an NCAP1: Base64URL envelope (${sealed.length} chars).`);
        setStatusText(`Text encrypted (${sealed.length} chars)`);
      } else {
        const plain = await decryptTextPayload(textInput, password);
        setTextOutput(plain);
        setResultInfo(`Verified GCM tag and decrypted ${plain.length} characters.`);
        setStatusText(`Text decrypted (${plain.length} chars)`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Text crypto operation failed.";
      setError(msg);
      setTextOutput("");
      setStatusText("Decryption failed — wrong password or tampered envelope.");
    } finally {
      setIsBusy(false);
    }
  }, [action, confirmPassword, file, mode, password, textInput]);

  const handleLoadSample = useCallback(() => {
    setMode("text");
    setAction("encrypt");
    setTextInput("Recovery codes (sample):\n1. 8F3A-K92M-P17Q\n2. 4B9X-T28N-W64Z\nGenerated offline — do not share.");
    setPassword("correct-horse-battery-staple");
    setConfirmPassword("correct-horse-battery-staple");
    setTextOutput("");
    setError(null);
    setResultInfo("Loaded sample secret note and password. Click Encrypt text to test.");
    setStatusText("Sample loaded in Text Encrypt mode");
  }, []);

  const handleCopyOutput = useCallback(async () => {
    if (!textOutput) return;
    await navigator.clipboard.writeText(textOutput);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }, [textOutput]);

  const webMcpTools = useMemo(
    () => [
      createAgentFileLoadTool(loadFiles, {
        description: "Load a file or .ncap vault into the AES-256-GCM Encryption Vault.",
      }),
      {
        name: "set_vault_mode",
        description: "Switch between file/text mode and encrypt/decrypt action.",
        inputSchema: {
          type: "object",
          properties: {
            mode: { type: "string", enum: ["file", "text"] },
            action: { type: "string", enum: ["encrypt", "decrypt"] },
          },
        },
        execute: (args: Record<string, unknown>) => {
          if (args.mode === "file" || args.mode === "text") setMode(args.mode);
          if (args.action === "encrypt" || args.action === "decrypt") setAction(args.action);
          return `Vault set to mode=${args.mode ?? mode}, action=${args.action ?? action}`;
        },
      },
      {
        name: "encrypt_or_decrypt_text",
        description: "Encrypt plaintext into NCAP1: format or decrypt an NCAP1: envelope using PBKDF2-SHA-256 (600k) + AES-256-GCM.",
        inputSchema: {
          type: "object",
          properties: {
            action: { type: "string", enum: ["encrypt", "decrypt"] },
            text: { type: "string" },
            password: { type: "string" },
          },
          required: ["action", "text", "password"],
        },
        execute: async (args: Record<string, unknown>) => {
          const act = args.action === "decrypt" ? "decrypt" : "encrypt";
          const txt = String(args.text ?? "");
          const pwd = String(args.password ?? "");
          return act === "encrypt"
            ? await encryptTextPayload(txt, pwd)
            : await decryptTextPayload(txt, pwd);
        },
      },
    ],
    [action, loadFiles, mode]
  );

  useWebMCP(webMcpTools);

  const toolState = isBusy ? "processing" : error ? "error" : resultInfo ? "ready" : "idle";

  return (
    <ToolPageShell
      toolId="encryption-vault"
      statusText={statusText}
      toolState={toolState}
      howItWorks={HOW_IT_WORKS}
      faqs={FAQS}
      actions={
        <button
          type="button"
          onClick={handleLoadSample}
          className="inline-flex h-10 items-center gap-1.5 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 text-xs font-bold hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)]"
        >
          <ToolIcon name="Sparkles" size={14} />
          <span>Try sample</span>
        </button>
      }
    >
      <QueryParamSync onInit={handleQueryInit} />

      {/* Mode & Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex border-[3px] border-[var(--border-main)] bg-[var(--bg-panel)]" role="tablist" aria-label="Vault mode">
          {(["file", "text"] as VaultMode[]).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              onClick={() => {
                setMode(m);
                setError(null);
                setResultInfo(null);
              }}
              className={`inline-flex h-10 items-center gap-2 px-4 text-sm font-bold ${
                mode === m
                  ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                  : "text-[var(--text-main)] hover:bg-[var(--bg-panel-muted)]"
              }`}
            >
              <ToolIcon name={m === "file" ? "FileStack" : "FileText"} size={15} />
              <span>{m === "file" ? "File vault (.ncap)" : "Text envelope (NCAP1:)"}</span>
            </button>
          ))}
        </div>

        <div className="inline-flex border-[3px] border-[var(--border-main)] bg-[var(--bg-panel)]" role="group" aria-label="Vault action">
          {(["encrypt", "decrypt"] as VaultAction[]).map((a) => (
            <button
              key={a}
              type="button"
              aria-pressed={action === a}
              onClick={() => {
                setAction(a);
                setError(null);
                setResultInfo(null);
              }}
              className={`inline-flex h-10 items-center gap-2 px-4 text-sm font-bold ${
                action === a
                  ? "bg-[var(--text-main)] text-[var(--bg-panel)]"
                  : "text-[var(--text-main)] hover:bg-[var(--bg-panel-muted)]"
              }`}
            >
              <ToolIcon name={a === "encrypt" ? "Lock" : "KeyRound"} size={15} />
              <span>{a === "encrypt" ? "Encrypt" : "Decrypt"}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Main Workspace */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="flex flex-col gap-4 lg:col-span-7">
          {mode === "file" ? (
            <div
              data-drag-active={isDragging}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                if (e.dataTransfer.files.length > 0) loadFiles(Array.from(e.dataTransfer.files));
              }}
              onClick={() => fileInputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              role="button"
              tabIndex={0}
              aria-label={action === "encrypt" ? "Select or drop file to encrypt" : "Select or drop .ncap file to decrypt"}
              className="neo-dropzone flex min-h-[260px] cursor-pointer flex-col items-center justify-center p-8 text-center"
            >
              <input
                ref={fileInputRef}
                type="file"
                className="hidden"
                accept={action === "decrypt" ? ".ncap,application/octet-stream" : undefined}
                onChange={(e) => {
                  if (e.target.files?.length) loadFiles(Array.from(e.target.files));
                }}
              />
              <UploadIconButton as="span" className="mb-3" />
              <p className="text-lg font-bold text-[var(--text-main)]">
                {file ? file.name : action === "encrypt" ? "Drop any file to encrypt" : "Drop a .ncap vault to decrypt"}
              </p>
              <p className="mt-1 text-sm text-[var(--text-soft)] tabular-nums">
                {file
                  ? `${formatFileSize(file.size)} · Click to replace`
                  : "Filename and bytes are encrypted locally with AES-256-GCM"}
              </p>
            </div>
          ) : (
            <div className="neo-panel flex flex-col gap-3 p-5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="vault-text-input" className="text-sm font-bold text-[var(--text-main)]">
                  {action === "encrypt" ? "Plaintext message" : "Encrypted NCAP1: envelope"}
                </label>
                <span className="text-xs font-semibold text-[var(--text-soft)] tabular-nums">
                  {textInput.length} chars
                </span>
              </div>
              <textarea
                id="vault-text-input"
                rows={7}
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
                placeholder={
                  action === "encrypt"
                    ? "Enter API keys, recovery codes, or confidential notes..."
                    : "Paste text starting with NCAP1:..."
                }
                className="w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] p-3 font-mono text-sm text-[var(--text-main)]"
              />

              {textOutput && (
                <div className="border-t-2 border-[var(--border-main)] pt-3">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <label htmlFor="vault-text-output" className="text-sm font-bold text-[var(--text-main)]">
                      {action === "encrypt" ? "Encrypted envelope (safe to share)" : "Decrypted plaintext"}
                    </label>
                    <button
                      type="button"
                      onClick={handleCopyOutput}
                      className="inline-flex h-8 items-center gap-1.5 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 text-xs font-bold hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)]"
                    >
                      <ToolIcon name={copied ? "Check" : "Copy"} size={13} />
                      <span>{copied ? "Copied" : "Copy"}</span>
                    </button>
                  </div>
                  <textarea
                    id="vault-text-output"
                    rows={5}
                    readOnly
                    value={textOutput}
                    className="w-full border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] p-3 font-mono text-xs text-[var(--text-main)] break-all"
                  />
                </div>
              )}
            </div>
          )}
        </div>

        {/* Controls Panel */}
        <div className="flex flex-col gap-4 lg:col-span-5">
          <div className="neo-panel flex flex-col gap-4 p-5">
            <div>
              <label htmlFor="vault-password" className="mb-1.5 block text-sm font-bold text-[var(--text-main)]">
                Passphrase
              </label>
              <div className="flex">
                <input
                  id="vault-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter a strong passphrase"
                  className="h-11 flex-1 border-2 border-[var(--border-main)] bg-[var(--bg-page)] px-3 text-sm text-[var(--text-main)]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="inline-flex h-11 w-11 items-center justify-center border-2 border-l-0 border-[var(--border-main)] bg-[var(--bg-panel)] hover:bg-[var(--bg-panel-muted)]"
                >
                  <ToolIcon name={showPassword ? "EyeOff" : "Eye"} size={16} />
                </button>
              </div>
            </div>

            {action === "encrypt" && (
              <div>
                <label htmlFor="vault-password-confirm" className="mb-1.5 block text-sm font-bold text-[var(--text-main)]">
                  Confirm passphrase (optional)
                </label>
                <input
                  id="vault-password-confirm"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter to prevent typos"
                  className="h-11 w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] px-3 text-sm text-[var(--text-main)]"
                />
              </div>
            )}

            <button
              type="button"
              onClick={handleProcess}
              disabled={isBusy}
              aria-busy={isBusy}
              className="neo-button inline-flex h-12 items-center justify-center gap-2 bg-[var(--color-accent)] px-6 text-sm font-black text-[var(--color-accent-ink)]"
            >
              <ToolIcon name={action === "encrypt" ? "Lock" : "KeyRound"} size={16} />
              <span>
                {isBusy
                  ? "Deriving key (600k rounds)..."
                  : mode === "file"
                    ? action === "encrypt"
                      ? "Encrypt & download .ncap"
                      : "Decrypt & restore file"
                    : action === "encrypt"
                      ? "Encrypt text"
                      : "Decrypt text"}
              </span>
            </button>

            {error && (
              <div role="alert" className="border-2 border-[var(--border-main)] bg-[var(--color-danger)]/15 px-3 py-2.5 text-sm font-semibold text-[var(--text-main)]">
                {error}
              </div>
            )}

            {resultInfo && !error && (
              <div className="border-2 border-[var(--border-main)] bg-[var(--color-success)]/20 px-3 py-2.5 text-sm font-semibold text-[var(--text-main)]">
                {resultInfo}
              </div>
            )}
          </div>

          <div className="neo-panel p-5">
            <h2 className="text-sm font-bold text-[var(--text-main)]">Cryptographic specification</h2>
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-xs tabular-nums">
              <dt className="text-[var(--text-soft)]">Cipher</dt>
              <dd className="font-bold text-[var(--text-main)]">AES-256-GCM</dd>
              <dt className="text-[var(--text-soft)]">KDF</dt>
              <dd className="font-bold text-[var(--text-main)]">PBKDF2-SHA-256</dd>
              <dt className="text-[var(--text-soft)]">Iterations</dt>
              <dd className="font-bold text-[var(--text-main)]">600,000</dd>
              <dt className="text-[var(--text-soft)]">Salt / IV</dt>
              <dd className="font-bold text-[var(--text-main)]">16 B / 12 B random</dd>
              <dt className="text-[var(--text-soft)]">File header</dt>
              <dd className="font-bold text-[var(--text-main)]">NCAP v0x01 + filename</dd>
              <dt className="text-[var(--text-soft)]">Text prefix</dt>
              <dd className="font-bold text-[var(--text-main)]">NCAP1: (Base64URL)</dd>
            </dl>
          </div>
        </div>
      </div>
    </ToolPageShell>
  );
}
