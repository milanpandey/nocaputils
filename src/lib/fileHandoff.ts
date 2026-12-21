// ─── Ephemeral In-Memory File Handoff Queue ──────────────────────────────────
// Transfers File objects between the homepage Universal Dropzone (or ⌘K palette)
// and a destination tool page during client-side navigation — zero upload,
// zero IndexedDB bloat, strictly in browser RAM.

let pendingFiles: File[] = [];
let pendingTimestamp = 0;

const MAX_AGE_MS = 60_000; // expire staged files after 60s if unused

export function stageHandoffFiles(files: File[]): void {
  pendingFiles = Array.from(files);
  pendingTimestamp = Date.now();
}

export function peekHandoffFiles(): File[] {
  if (!pendingFiles.length) return [];
  if (Date.now() - pendingTimestamp > MAX_AGE_MS) {
    pendingFiles = [];
    return [];
  }
  return pendingFiles;
}

export function consumeHandoffFiles(): File[] {
  const files = peekHandoffFiles();
  pendingFiles = [];
  pendingTimestamp = 0;
  return files;
}
