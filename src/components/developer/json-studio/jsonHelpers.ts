import * as yaml from "js-yaml";

export type JsonTab = "format" | "tree" | "query" | "types" | "convert";

export interface ParseErrorInfo {
  message: string;
  line: number | null;
  column: number | null;
  position: number | null;
}

export function locateJsonError(input: string, err: unknown): ParseErrorInfo {
  const message = err instanceof Error ? err.message : "Invalid JSON";
  const lineColMatch = message.match(/line\s+(\d+)\s+column\s+(\d+)/i);
  if (lineColMatch) {
    return {
      message,
      line: parseInt(lineColMatch[1], 10),
      column: parseInt(lineColMatch[2], 10),
      position: null,
    };
  }
  const posMatch = message.match(/position\s+(\d+)/i);
  if (posMatch) {
    const pos = Math.min(input.length, parseInt(posMatch[1], 10));
    const slice = input.slice(0, pos);
    const lines = slice.split("\n");
    return {
      message,
      line: lines.length,
      column: lines[lines.length - 1].length + 1,
      position: pos,
    };
  }
  return { message, line: null, column: null, position: null };
}

export function sortKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeysDeep);
  if (value !== null && typeof value === "object") {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort((a, b) =>
      a.localeCompare(b)
    )) {
      sorted[key] = sortKeysDeep((value as Record<string, unknown>)[key]);
    }
    return sorted;
  }
  return value;
}

export function flattenObject(
  value: unknown,
  prefix = "",
  out: Record<string, unknown> = {}
): Record<string, unknown> {
  if (value === null || typeof value !== "object") {
    out[prefix || "value"] = value;
    return out;
  }
  if (Array.isArray(value)) {
    if (value.length === 0) {
      out[prefix || "value"] = [];
      return out;
    }
    value.forEach((item, idx) => {
      const next = prefix ? `${prefix}[${idx}]` : `[${idx}]`;
      flattenObject(item, next, out);
    });
    return out;
  }
  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length === 0 && prefix) {
    out[prefix] = {};
    return out;
  }
  for (const [k, v] of entries) {
    const next = prefix ? `${prefix}.${k}` : k;
    flattenObject(v, next, out);
  }
  return out;
}

export function unflattenObject(flat: Record<string, unknown>): unknown {
  const result: Record<string, unknown> = {};
  const tokenRegex = /([^.[\]]+)|\[(\d+)\]/g;

  for (const [path, val] of Object.entries(flat)) {
    const tokens: (string | number)[] = [];
    let match: RegExpExecArray | null;
    tokenRegex.lastIndex = 0;
    while ((match = tokenRegex.exec(path)) !== null) {
      tokens.push(match[2] !== undefined ? parseInt(match[2], 10) : match[1]);
    }
    if (tokens.length === 0) continue;

    let cursor: Record<string, unknown> | unknown[] = result;
    for (let i = 0; i < tokens.length - 1; i++) {
      const t = tokens[i];
      const nextIsIndex = typeof tokens[i + 1] === "number";
      if (typeof t === "number" && Array.isArray(cursor)) {
        if (cursor[t] === undefined) cursor[t] = nextIsIndex ? [] : {};
        cursor = cursor[t] as Record<string, unknown> | unknown[];
      } else {
        const obj = cursor as Record<string, unknown>;
        const key = String(t);
        if (obj[key] === undefined) obj[key] = nextIsIndex ? [] : {};
        cursor = obj[key] as Record<string, unknown> | unknown[];
      }
    }
    const last = tokens[tokens.length - 1];
    if (typeof last === "number" && Array.isArray(cursor)) {
      cursor[last] = val;
    } else {
      (cursor as Record<string, unknown>)[String(last)] = val;
    }
  }

  return Object.keys(result).length === 1 && "" in result ? result[""] : result;
}

// ─── JSONPath Evaluator ──────────────────────────────────────────────────────
type PathStep =
  | { type: "prop"; key: string }
  | { type: "wildcard" }
  | { type: "recursive"; key: string | "*" }
  | { type: "index"; index: number }
  | { type: "slice"; start: number; end?: number };

function parseJsonPath(raw: string): PathStep[] {
  const expr = raw.trim().replace(/^\$\.?/, "");
  if (!expr) return [];
  const steps: PathStep[] = [];
  let i = 0;
  while (i < expr.length) {
    if (expr[i] === ".") {
      if (expr[i + 1] === ".") {
        i += 2;
        if (expr[i] === "*") {
          steps.push({ type: "recursive", key: "*" });
          i++;
        } else {
          let key = "";
          while (i < expr.length && expr[i] !== "." && expr[i] !== "[") key += expr[i++];
          if (key) steps.push({ type: "recursive", key });
        }
        continue;
      }
      i++;
      continue;
    }
    if (expr[i] === "[") {
      const close = expr.indexOf("]", i);
      if (close === -1) throw new Error("Unclosed '[' in JSONPath expression.");
      const inside = expr.slice(i + 1, close).trim();
      i = close + 1;
      if (inside === "*") {
        steps.push({ type: "wildcard" });
      } else if (
        (inside.startsWith("'") && inside.endsWith("'")) ||
        (inside.startsWith('"') && inside.endsWith('"'))
      ) {
        steps.push({ type: "prop", key: inside.slice(1, -1) });
      } else if (inside.includes(":")) {
        const [s, e] = inside.split(":").map((p) => p.trim());
        steps.push({
          type: "slice",
          start: s ? parseInt(s, 10) : 0,
          end: e ? parseInt(e, 10) : undefined,
        });
      } else if (/^-?\d+$/.test(inside)) {
        steps.push({ type: "index", index: parseInt(inside, 10) });
      } else {
        steps.push({ type: "prop", key: inside });
      }
      continue;
    }
    if (expr[i] === "*") {
      steps.push({ type: "wildcard" });
      i++;
      continue;
    }
    let key = "";
    while (i < expr.length && expr[i] !== "." && expr[i] !== "[") key += expr[i++];
    if (key) steps.push({ type: "prop", key });
  }
  return steps;
}

function collectRecursive(node: unknown, key: string | "*", out: unknown[]) {
  if (node === null || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const item of node) {
      if (key === "*") out.push(item);
      collectRecursive(item, key, out);
    }
  } else {
    const obj = node as Record<string, unknown>;
    for (const [k, v] of Object.entries(obj)) {
      if (key === "*" || k === key) out.push(v);
      collectRecursive(v, key, out);
    }
  }
}

export function evaluateJsonPath(data: unknown, path: string): unknown[] {
  const steps = parseJsonPath(path);
  let current: unknown[] = [data];

  for (const step of steps) {
    const next: unknown[] = [];
    for (const item of current) {
      if (step.type === "recursive") {
        collectRecursive(item, step.key, next);
      } else if (step.type === "prop") {
        if (item !== null && typeof item === "object" && !Array.isArray(item)) {
          const obj = item as Record<string, unknown>;
          if (step.key in obj) next.push(obj[step.key]);
        }
      } else if (step.type === "wildcard") {
        if (Array.isArray(item)) next.push(...item);
        else if (item !== null && typeof item === "object") {
          next.push(...Object.values(item as Record<string, unknown>));
        }
      } else if (step.type === "index") {
        if (Array.isArray(item)) {
          const idx = step.index < 0 ? item.length + step.index : step.index;
          if (idx >= 0 && idx < item.length) next.push(item[idx]);
        }
      } else if (step.type === "slice") {
        if (Array.isArray(item)) {
          next.push(...item.slice(step.start, step.end));
        }
      }
    }
    current = next;
  }

  return current;
}

// ─── TypeScript Interface Generator ──────────────────────────────────────────
function toPascalCase(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9]+/g, " ").trim();
  if (!cleaned) return "Root";
  return cleaned
    .split(/\s+/)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join("");
}

function singularize(name: string): string {
  if (name.endsWith("ies") && name.length > 3) return name.slice(0, -3) + "y";
  if (name.endsWith("s") && name.length > 2 && !name.endsWith("ss")) return name.slice(0, -1);
  return name + "Item";
}

export function generateTypeScript(data: unknown, rootName = "Root"): string {
  const interfaces = new Map<string, Map<string, { types: Set<string>; optional: boolean }>>();

  function ensureUniqueName(base: string): string {
    const clean = toPascalCase(base);
    return /^[0-9]/.test(clean) ? `T${clean}` : clean;
  }

  function infer(val: unknown, nameHint: string): string {
    if (val === null) return "null";
    if (typeof val === "string") return "string";
    if (typeof val === "number") return "number";
    if (typeof val === "boolean") return "boolean";
    if (Array.isArray(val)) {
      if (val.length === 0) return "unknown[]";
      const elemTypes = new Set<string>();
      const objItems = val.filter(
        (v): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v)
      );
      if (objItems.length > 0) {
        const itemName = ensureUniqueName(singularize(nameHint));
        mergeObjects(objItems, itemName);
        elemTypes.add(itemName);
      }
      for (const item of val) {
        if (item === null || typeof item !== "object" || Array.isArray(item)) {
          elemTypes.add(infer(item, nameHint));
        }
      }
      const union = Array.from(elemTypes).join(" | ");
      return elemTypes.size > 1 ? `(${union})[]` : `${union}[]`;
    }
    const ifaceName = ensureUniqueName(nameHint);
    mergeObjects([val as Record<string, unknown>], ifaceName);
    return ifaceName;
  }

  function mergeObjects(objs: Record<string, unknown>[], ifaceName: string) {
    let fields = interfaces.get(ifaceName);
    if (!fields) {
      fields = new Map();
      interfaces.set(ifaceName, fields);
    }
    const keyCounts = new Map<string, number>();
    for (const obj of objs) {
      for (const key of Object.keys(obj)) {
        keyCounts.set(key, (keyCounts.get(key) ?? 0) + 1);
      }
    }
    for (const obj of objs) {
      for (const [key, val] of Object.entries(obj)) {
        let field = fields.get(key);
        if (!field) {
          field = { types: new Set(), optional: false };
          fields.set(key, field);
        }
        field.types.add(infer(val, key));
        if ((keyCounts.get(key) ?? 0) < objs.length) {
          field.optional = true;
        }
      }
    }
  }

  const safeRoot = ensureUniqueName(rootName);
  const rootType = infer(data, safeRoot);

  const lines: string[] = [];
  if (Array.isArray(data) || data === null || typeof data !== "object") {
    lines.push(`export type ${safeRoot} = ${rootType};`);
    lines.push("");
  }

  const ordered = Array.from(interfaces.entries());
  // Put root interface first if present
  ordered.sort(([a], [b]) => (a === safeRoot ? -1 : b === safeRoot ? 1 : 0));

  for (const [name, fields] of ordered) {
    lines.push(`export interface ${name} {`);
    for (const [key, meta] of fields.entries()) {
      const safeKey = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(key) ? key : JSON.stringify(key);
      const opt = meta.optional ? "?" : "";
      const t = Array.from(meta.types).join(" | ") || "unknown";
      lines.push(`  ${safeKey}${opt}: ${t};`);
    }
    lines.push("}");
    lines.push("");
  }

  return lines.join("\n").trim();
}

// ─── JSON Schema Draft-07 Generator ──────────────────────────────────────────
export function generateJsonSchema(data: unknown, title = "Root"): Record<string, unknown> {
  function inferSchema(val: unknown): Record<string, unknown> {
    if (val === null) return { type: "null" };
    if (typeof val === "boolean") return { type: "boolean" };
    if (typeof val === "number") {
      return { type: Number.isInteger(val) ? "integer" : "number" };
    }
    if (typeof val === "string") {
      const schema: Record<string, unknown> = { type: "string" };
      if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(val)) schema.format = "date-time";
      else if (/^\d{4}-\d{2}-\d{2}$/.test(val)) schema.format = "date";
      else if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) schema.format = "email";
      else if (/^https?:\/\//.test(val)) schema.format = "uri";
      return schema;
    }
    if (Array.isArray(val)) {
      if (val.length === 0) return { type: "array", items: {} };
      const first = val[0];
      if (
        val.every((item) => item !== null && typeof item === "object" && !Array.isArray(item))
      ) {
        const mergedProps: Record<string, Record<string, unknown>> = {};
        const counts = new Map<string, number>();
        for (const obj of val as Record<string, unknown>[]) {
          for (const [k, v] of Object.entries(obj)) {
            counts.set(k, (counts.get(k) ?? 0) + 1);
            const propSchema = inferSchema(v);
            if (!mergedProps[k]) {
              mergedProps[k] = propSchema;
            } else if (mergedProps[k].type !== propSchema.type) {
              const prevTypes = Array.isArray(mergedProps[k].type)
                ? (mergedProps[k].type as string[])
                : [String(mergedProps[k].type)];
              const nextType = String(propSchema.type);
              mergedProps[k] = {
                type: Array.from(new Set([...prevTypes, nextType])),
              };
            }
          }
        }
        const required = Array.from(counts.entries())
          .filter(([, c]) => c === val.length)
          .map(([k]) => k);
        return {
          type: "array",
          items: {
            type: "object",
            properties: mergedProps,
            ...(required.length > 0 ? { required } : {}),
            additionalProperties: false,
          },
        };
      }
      return { type: "array", items: inferSchema(first) };
    }
    const properties: Record<string, unknown> = {};
    const required: string[] = [];
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      properties[k] = inferSchema(v);
      required.push(k);
    }
    return {
      type: "object",
      properties,
      ...(required.length > 0 ? { required } : {}),
      additionalProperties: false,
    };
  }

  return {
    $schema: "http://json-schema.org/draft-07/schema#",
    title,
    ...inferSchema(data),
  };
}

// ─── YAML & XML Converters ───────────────────────────────────────────────────
export function jsonToYaml(data: unknown): string {
  return yaml.dump(data, { indent: 2, lineWidth: 100, noRefs: true });
}

export function yamlToJson(yamlText: string): unknown {
  return yaml.load(yamlText);
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function sanitizeTagName(name: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9_.-]/g, "_");
  return /^[a-zA-Z_]/.test(cleaned) ? cleaned : `n_${cleaned}`;
}

export function jsonToXml(data: unknown, rootTag = "root"): string {
  const renderNode = (val: unknown, tag: string, depth: number): string => {
    const pad = "  ".repeat(depth);
    const safeTag = sanitizeTagName(tag);
    if (val === null || val === undefined) return `${pad}<${safeTag} />`;
    if (typeof val !== "object") {
      return `${pad}<${safeTag}>${escapeXml(String(val))}</${safeTag}>`;
    }
    if (Array.isArray(val)) {
      if (val.length === 0) return `${pad}<${safeTag} />`;
      return val.map((item) => renderNode(item, safeTag, depth)).join("\n");
    }
    const entries = Object.entries(val as Record<string, unknown>);
    if (entries.length === 0) return `${pad}<${safeTag} />`;
    const children = entries
      .map(([k, v]) =>
        Array.isArray(v)
          ? `${pad}  <${sanitizeTagName(k)}>\n${v
              .map((item) => renderNode(item, singularize(k), depth + 2))
              .join("\n")}\n${pad}  </${sanitizeTagName(k)}>`
          : renderNode(v, k, depth + 1)
      )
      .join("\n");
    return `${pad}<${safeTag}>\n${children}\n${pad}</${safeTag}>`;
  };

  return `<?xml version="1.0" encoding="UTF-8"?>\n${renderNode(data, rootTag, 0)}`;
}

function coercePrimitive(text: string): unknown {
  const t = text.trim();
  if (t === "true") return true;
  if (t === "false") return false;
  if (t === "null") return null;
  if (/^-?\d+(\.\d+)?$/.test(t)) return Number(t);
  return text;
}

export function xmlToJson(xmlText: string): unknown {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, "application/xml");
  const parseErr = doc.querySelector("parsererror");
  if (parseErr) {
    throw new Error(parseErr.textContent?.trim() || "Invalid XML syntax.");
  }

  const walk = (el: Element): unknown => {
    const obj: Record<string, unknown> = {};
    if (el.attributes.length > 0) {
      for (const attr of Array.from(el.attributes)) {
        obj[`@${attr.name}`] = coercePrimitive(attr.value);
      }
    }
    const childElements = Array.from(el.children);
    if (childElements.length === 0) {
      const text = el.textContent ?? "";
      if (el.attributes.length === 0) {
        return text.trim() === "" ? null : coercePrimitive(text.trim());
      }
      if (text.trim() !== "") obj["#text"] = coercePrimitive(text.trim());
      return obj;
    }
    for (const child of childElements) {
      const childVal = walk(child);
      if (child.tagName in obj) {
        const existing = obj[child.tagName];
        obj[child.tagName] = Array.isArray(existing)
          ? [...existing, childVal]
          : [existing, childVal];
      } else {
        obj[child.tagName] = childVal;
      }
    }
    return obj;
  };

  const root = doc.documentElement;
  return { [root.tagName]: walk(root) };
}

export const SAMPLE_JSON = JSON.stringify(
  {
    service: "nocaputils-api",
    version: "2.4.0",
    generatedAt: "2026-12-19T10:00:00Z",
    users: [
      { id: 1, name: "Ada Lovelace", email: "ada@example.org", role: "admin", active: true, score: 98.5 },
      { id: 2, name: "Grace Hopper", email: "grace@example.org", role: "maintainer", active: true, score: 96.2 },
      { id: 3, name: "Linus Torvalds", email: "linus@example.org", role: "reviewer", active: false, score: 91.0 },
    ],
    limits: {
      requestsPerMinute: 120,
      maxPayloadMb: 10,
      allowedOrigins: ["https://nocaputils.com", "http://localhost:3000"],
    },
  },
  null,
  2
);
