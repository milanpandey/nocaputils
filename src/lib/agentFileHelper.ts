// ─── Agentic File Injection Helper (WebMCP) ──────────────────────────────────
// Enables browser AI agents to pass files into local tools as UTF-8 text,
// Base64, or Data URLs without triggering blocked native OS file dialogs.

import type { WebMCPTool } from "@/hooks/useWebMCP";

export interface AgentFilePayload {
  filename: string;
  content: string;
  encoding?: "utf8" | "base64" | "data_url";
  mimeType?: string;
}

const MIME_BY_EXT: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  avif: "image/avif",
  gif: "image/gif",
  bmp: "image/bmp",
  svg: "image/svg+xml",
  ico: "image/x-icon",
  pdf: "application/pdf",
  json: "application/json",
  csv: "text/csv",
  tsv: "text/tab-separated-values",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  yaml: "application/yaml",
  yml: "application/yaml",
  xml: "application/xml",
  txt: "text/plain",
  md: "text/markdown",
  html: "text/html",
  css: "text/css",
  js: "text/javascript",
  ts: "text/typescript",
  zip: "application/zip",
};

function guessMimeType(filename: string, fallback = "application/octet-stream"): string {
  const ext = filename.split(".").pop()?.toLowerCase() ?? "";
  return MIME_BY_EXT[ext] ?? fallback;
}

export function createFileFromAgentInput(payload: AgentFilePayload): File {
  const filename = (payload.filename || "agent-input.bin").trim();
  const encoding = payload.encoding ?? "utf8";
  const content = payload.content ?? "";

  if (encoding === "data_url" && content.startsWith("data:")) {
    const commaIdx = content.indexOf(",");
    if (commaIdx === -1) throw new Error("Invalid data URL: missing comma separator.");
    const header = content.slice(5, commaIdx);
    const dataPart = content.slice(commaIdx + 1);
    const isB64 = header.endsWith(";base64");
    const mimeMatch = header.replace(/;base64$/, "").trim();
    const resolvedMime = payload.mimeType || mimeMatch || guessMimeType(filename);
    if (isB64) {
      const binary = atob(dataPart);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      return new File([bytes], filename, { type: resolvedMime });
    }
    return new File([decodeURIComponent(dataPart)], filename, { type: resolvedMime });
  }

  if (encoding === "base64") {
    const cleaned = content.replace(/^data:[^;]+;base64,/, "").replace(/\s+/g, "");
    const binary = atob(cleaned);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new File([bytes], filename, { type: payload.mimeType || guessMimeType(filename) });
  }

  return new File([content], filename, {
    type: payload.mimeType || guessMimeType(filename, "text/plain;charset=utf-8"),
  });
}

export function createAgentFileLoadTool(
  onFilesLoaded: (files: File[]) => void | Promise<void>,
  options?: { name?: string; description?: string }
): WebMCPTool {
  return {
    name: options?.name ?? "load_file_content",
    description:
      options?.description ??
      "Load a file directly into this tool using utf8 text, base64 bytes, or a data URL (bypasses native OS file dialogs).",
    inputSchema: {
      type: "object",
      properties: {
        filename: {
          type: "string",
          description: "Filename with extension, e.g. 'photo.png', 'data.csv', 'secret.pdf'.",
        },
        content: {
          type: "string",
          description: "Raw UTF-8 text, base64-encoded bytes, or full data: URL.",
        },
        encoding: {
          type: "string",
          enum: ["utf8", "base64", "data_url"],
          description: "Encoding of the content field. Defaults to 'utf8'.",
        },
        mimeType: {
          type: "string",
          description: "Optional MIME type override, e.g. 'image/png' or 'application/pdf'.",
        },
      },
      required: ["filename", "content"],
    },
    execute: async (args) => {
      try {
        const file = createFileFromAgentInput({
          filename: String(args.filename ?? "input.bin"),
          content: String(args.content ?? ""),
          encoding:
            args.encoding === "base64" || args.encoding === "data_url"
              ? args.encoding
              : "utf8",
          mimeType: typeof args.mimeType === "string" ? args.mimeType : undefined,
        });
        await onFilesLoaded([file]);
        return `Loaded "${file.name}" (${file.size} bytes, ${file.type || "unknown type"}) into tool.`;
      } catch (err) {
        return `Error loading file: ${err instanceof Error ? err.message : "Invalid payload"}`;
      }
    },
  };
}
