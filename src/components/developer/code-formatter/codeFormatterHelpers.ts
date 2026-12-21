export type FormatterTab = "curl" | "format" | "gitignore";
export type CurlTarget = "fetch" | "axios" | "python" | "go" | "rust";
export type FormatLang = "sql" | "html" | "css" | "javascript";

export interface ParsedCurl {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: string | null;
  isJson: boolean;
  auth: { user: string; pass: string } | null;
  compressed: boolean;
}

function tokenizeShell(cmd: string): string[] {
  const cleaned = cmd.replace(/\\\r?\n/g, " ");
  const tokens: string[] = [];
  let current = "";
  let quote: "'" | '"' | null = null;
  let escape = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (escape) {
      current += ch;
      escape = false;
      continue;
    }
    if (ch === "\\" && quote !== "'") {
      escape = true;
      continue;
    }
    if (quote) {
      if (ch === quote) quote = null;
      else current += ch;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      continue;
    }
    if (/\s/.test(ch)) {
      if (current.length > 0) {
        tokens.push(current);
        current = "";
      }
      continue;
    }
    current += ch;
  }
  if (current.length > 0) tokens.push(current);
  return tokens;
}

export function parseCurlCommand(raw: string): ParsedCurl {
  const tokens = tokenizeShell(raw.trim());
  let method = "";
  let url = "";
  const headers: Record<string, string> = {};
  const dataParts: string[] = [];
  let isJson = false;
  let auth: { user: string; pass: string } | null = null;
  let compressed = false;

  let i = 0;
  if (tokens[0]?.toLowerCase() === "curl") i = 1;

  while (i < tokens.length) {
    const tok = tokens[i];
    if (tok === "-X" || tok === "--request") {
      method = (tokens[++i] ?? "GET").toUpperCase();
    } else if (tok === "-H" || tok === "--header") {
      const h = tokens[++i] ?? "";
      const colon = h.indexOf(":");
      if (colon > 0) {
        headers[h.slice(0, colon).trim()] = h.slice(colon + 1).trim();
      }
    } else if (tok === "-d" || tok === "--data" || tok === "--data-raw" || tok === "--data-binary" || tok === "--data-urlencode") {
      dataParts.push(tokens[++i] ?? "");
    } else if (tok === "--json") {
      dataParts.push(tokens[++i] ?? "");
      isJson = true;
      if (!Object.keys(headers).some((k) => k.toLowerCase() === "content-type")) {
        headers["Content-Type"] = "application/json";
      }
      if (!Object.keys(headers).some((k) => k.toLowerCase() === "accept")) {
        headers["Accept"] = "application/json";
      }
    } else if (tok === "-u" || tok === "--user") {
      const cred = tokens[++i] ?? "";
      const idx = cred.indexOf(":");
      auth = idx >= 0 ? { user: cred.slice(0, idx), pass: cred.slice(idx + 1) } : { user: cred, pass: "" };
    } else if (tok === "--compressed") {
      compressed = true;
    } else if (tok === "--url") {
      url = tokens[++i] ?? "";
    } else if (tok === "-A" || tok === "--user-agent") {
      headers["User-Agent"] = tokens[++i] ?? "";
    } else if (tok.startsWith("-")) {
      // Skip value for common value-taking flags
      if (["-o", "--output", "-F", "--form", "-b", "--cookie", "-e", "--referer", "--max-time", "-m", "--connect-timeout"].includes(tok)) {
        i++;
      }
    } else if (!url) {
      url = tok;
    }
    i++;
  }

  const body = dataParts.length > 0 ? dataParts.join("&") : null;
  if (!method) method = body !== null ? "POST" : "GET";
  if (body && !isJson) {
    const ct = Object.entries(headers).find(([k]) => k.toLowerCase() === "content-type")?.[1] ?? "";
    if (ct.includes("application/json")) isJson = true;
    else {
      try {
        JSON.parse(body);
        if (body.trim().startsWith("{") || body.trim().startsWith("[")) isJson = true;
      } catch {
        // leave false
      }
    }
  }
  if (!url) throw new Error("No target URL found in cURL command.");
  return { method, url, headers, body, isJson, auth, compressed };
}

function escapeJsStr(s: string): string {
  return JSON.stringify(s);
}

export function generateCurlCode(parsed: ParsedCurl, target: CurlTarget): string {
  const hdrs = { ...parsed.headers };
  if (parsed.auth && !Object.keys(hdrs).some((k) => k.toLowerCase() === "authorization")) {
    const encoded = typeof btoa !== "undefined"
      ? btoa(`${parsed.auth.user}:${parsed.auth.pass}`)
      : `${parsed.auth.user}:${parsed.auth.pass}`;
    hdrs["Authorization"] = `Basic ${encoded}`;
  }
  if (parsed.compressed && !Object.keys(hdrs).some((k) => k.toLowerCase() === "accept-encoding")) {
    hdrs["Accept-Encoding"] = "gzip, deflate, br";
  }
  const hasHeaders = Object.keys(hdrs).length > 0;

  if (target === "fetch") {
    const opts: string[] = [`  method: ${escapeJsStr(parsed.method)},`];
    if (hasHeaders) {
      opts.push(`  headers: ${JSON.stringify(hdrs, null, 2).replace(/\n/g, "\n  ")},`);
    }
    if (parsed.body !== null) {
      if (parsed.isJson) {
        try {
          const obj = JSON.parse(parsed.body);
          opts.push(`  body: JSON.stringify(${JSON.stringify(obj, null, 2).replace(/\n/g, "\n  ")}),`);
        } catch {
          opts.push(`  body: ${escapeJsStr(parsed.body)},`);
        }
      } else {
        opts.push(`  body: ${escapeJsStr(parsed.body)},`);
      }
    }
    return `const response = await fetch(${escapeJsStr(parsed.url)}, {\n${opts.join("\n")}\n});\nconst data = await response.json();\nconsole.log(data);`;
  }

  if (target === "axios") {
    const cfg: string[] = [
      `  method: ${escapeJsStr(parsed.method.toLowerCase())},`,
      `  url: ${escapeJsStr(parsed.url)},`,
    ];
    if (hasHeaders) {
      cfg.push(`  headers: ${JSON.stringify(hdrs, null, 2).replace(/\n/g, "\n  ")},`);
    }
    if (parsed.body !== null) {
      if (parsed.isJson) {
        try {
          cfg.push(`  data: ${JSON.stringify(JSON.parse(parsed.body), null, 2).replace(/\n/g, "\n  ")},`);
        } catch {
          cfg.push(`  data: ${escapeJsStr(parsed.body)},`);
        }
      } else {
        cfg.push(`  data: ${escapeJsStr(parsed.body)},`);
      }
    }
    return `import axios from "axios";\n\nconst { data } = await axios({\n${cfg.join("\n")}\n});\nconsole.log(data);`;
  }

  if (target === "python") {
    const lines = ["import requests", ""];
    const pyHeaders = { ...parsed.headers };
    const callArgs = [`${escapeJsStr(parsed.url)}`];
    if (Object.keys(pyHeaders).length > 0) {
      lines.push(`headers = ${JSON.stringify(pyHeaders, null, 4)}`);
      callArgs.push("headers=headers");
    }
    if (parsed.auth) {
      callArgs.push(`auth=(${escapeJsStr(parsed.auth.user)}, ${escapeJsStr(parsed.auth.pass)})`);
    }
    if (parsed.body !== null) {
      if (parsed.isJson) {
        try {
          const pretty = JSON.stringify(JSON.parse(parsed.body), null, 4)
            .replace(/\btrue\b/g, "True")
            .replace(/\bfalse\b/g, "False")
            .replace(/\bnull\b/g, "None");
          lines.push(`payload = ${pretty}`);
          callArgs.push("json=payload");
        } catch {
          lines.push(`data = ${escapeJsStr(parsed.body)}`);
          callArgs.push("data=data");
        }
      } else {
        lines.push(`data = ${escapeJsStr(parsed.body)}`);
        callArgs.push("data=data");
      }
    }
    lines.push("");
    lines.push(`response = requests.${parsed.method.toLowerCase()}(${callArgs.join(", ")})`);
    lines.push("print(response.status_code, response.text)");
    return lines.join("\n");
  }

  if (target === "go") {
    const bodySetup =
      parsed.body !== null
        ? `payload := strings.NewReader(${escapeJsStr(parsed.body)})\n\treq, err := http.NewRequest(${escapeJsStr(parsed.method)}, ${escapeJsStr(parsed.url)}, payload)`
        : `req, err := http.NewRequest(${escapeJsStr(parsed.method)}, ${escapeJsStr(parsed.url)}, nil)`;
    const hdrLines = Object.entries(hdrs)
      .map(([k, v]) => `\treq.Header.Set(${escapeJsStr(k)}, ${escapeJsStr(v)})`)
      .join("\n");
    const stringsImport = parsed.body !== null ? `\t"strings"\n` : "";
    return `package main\n\nimport (\n\t"fmt"\n\t"io"\n\t"net/http"\n${stringsImport})\n\nfunc main() {\n\t${bodySetup}\n\tif err != nil {\n\t\tpanic(err)\n\t}\n${hdrLines ? hdrLines + "\n" : ""}\tres, err := http.DefaultClient.Do(req)\n\tif err != nil {\n\t\tpanic(err)\n\t}\n\tdefer res.Body.Close()\n\tbody, _ := io.ReadAll(res.Body)\n\tfmt.Println(res.Status, string(body))\n}`;
  }

  // rust reqwest
  const hdrLines = Object.entries(hdrs)
    .map(([k, v]) => `        .header(${escapeJsStr(k)}, ${escapeJsStr(v)})`)
    .join("\n");
  const bodyLine =
    parsed.body !== null ? `\n        .body(${escapeJsStr(parsed.body)})` : "";
  const methodFn = parsed.method.toLowerCase();
  const builder = ["get", "post", "put", "patch", "delete", "head"].includes(methodFn)
    ? `client.${methodFn}(${escapeJsStr(parsed.url)})`
    : `client.request(reqwest::Method::from_bytes(b${escapeJsStr(parsed.method)})?, ${escapeJsStr(parsed.url)})`;
  return `#[tokio::main]\nasync fn main() -> Result<(), Box<dyn std::error::Error>> {\n    let client = reqwest::Client::new();\n    let res = ${builder}\n${hdrLines ? hdrLines + "\n" : ""}${bodyLine ? bodyLine.trimStart() + "\n" : ""}        .send()\n        .await?;\n    println!("{} {}", res.status(), res.text().await?);\n    Ok(())\n}`;
}

export const SAMPLE_CURL = `curl -X POST "https://api.example.com/v1/tokens" \\
  -H "Content-Type: application/json" \\
  -H "X-Client: nocaputils" \\
  -u "demo:secret123" \\
  --compressed \\
  --data-raw '{"scope":"read:metrics","ttlSeconds":3600}'`;

// ─── Offline Beautifier / Minifier ───────────────────────────────────────────
export function formatOrMinifyCode(code: string, lang: FormatLang, mode: "beautify" | "minify"): string {
  const src = code.trim();
  if (!src) return "";

  if (lang === "sql") {
    if (mode === "minify") {
      return src
        .replace(/--.*$/gm, "")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\s+/g, " ")
        .trim();
    }
    const keywords = [
      "SELECT", "FROM", "WHERE", "GROUP BY", "ORDER BY", "HAVING", "LIMIT", "OFFSET",
      "INNER JOIN", "LEFT JOIN", "RIGHT JOIN", "FULL JOIN", "JOIN", "VALUES", "SET",
      "UNION ALL", "UNION",
    ];
    let formatted = src.replace(/\s+/g, " ");
    for (const kw of keywords) {
      formatted = formatted.replace(new RegExp(`\\b${kw}\\b`, "gi"), `\n${kw}`);
    }
    formatted = formatted
      .replace(/,\s*/g, ",\n  ")
      .replace(/\b(AND|OR)\b/gi, "\n  $1")
      .replace(/^\n+/, "");
    return formatted.trim();
  }

  if (lang === "css") {
    if (mode === "minify") {
      return src
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\s+/g, " ")
        .replace(/\s*([{}:;,>~])\s*/g, "$1")
        .replace(/;}/g, "}")
        .trim();
    }
    let out = "";
    let depth = 0;
    const flat = src.replace(/\s+/g, " ").trim();
    for (let i = 0; i < flat.length; i++) {
      const ch = flat[i];
      if (ch === "{") {
        out += " {\n" + "  ".repeat(++depth);
      } else if (ch === "}") {
        depth = Math.max(0, depth - 1);
        out = out.trimEnd() + "\n" + "  ".repeat(depth) + "}\n" + (depth === 0 ? "\n" : "  ".repeat(depth));
      } else if (ch === ";") {
        out += ";\n" + "  ".repeat(depth);
      } else {
        out += ch;
      }
    }
    return out.replace(/\n{3,}/g, "\n\n").trim();
  }

  if (lang === "html") {
    if (mode === "minify") {
      return src
        .replace(/<!--[\s\S]*?-->/g, "")
        .replace(/>\s+</g, "><")
        .replace(/\s{2,}/g, " ")
        .trim();
    }
    const tokens = src.replace(/>\s*</g, ">\n<").split("\n");
    const voidTags = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);
    let depth = 0;
    const lines: string[] = [];
    for (const raw of tokens) {
      const tok = raw.trim();
      if (!tok) continue;
      if (tok.startsWith("</")) depth = Math.max(0, depth - 1);
      lines.push("  ".repeat(depth) + tok);
      const openMatch = tok.match(/^<([a-zA-Z0-9-]+)[^>]*>$/);
      if (openMatch && !tok.endsWith("/>") && !tok.startsWith("</") && !tok.includes("</") && !voidTags.has(openMatch[1].toLowerCase())) {
        depth++;
      }
    }
    return lines.join("\n");
  }

  // JavaScript
  if (mode === "minify") {
    return src
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/(^|[^:])\/\/.*$/gm, "$1")
      .replace(/\s+/g, " ")
      .replace(/\s*([{}();,=+\-*/<>:?&|])\s*/g, "$1")
      .trim();
  }
  let out = "";
  let depth = 0;
  let inStr: string | null = null;
  let esc = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (esc) {
      out += ch;
      esc = false;
      continue;
    }
    if (inStr) {
      out += ch;
      if (ch === "\\") esc = true;
      else if (ch === inStr) inStr = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      inStr = ch;
      out += ch;
      continue;
    }
    if (ch === "{" || ch === "[") {
      depth++;
      out += `${ch}\n${"  ".repeat(depth)}`;
    } else if (ch === "}" || ch === "]") {
      depth = Math.max(0, depth - 1);
      out = out.trimEnd() + `\n${"  ".repeat(depth)}${ch}`;
    } else if (ch === ";") {
      out += `;\n${"  ".repeat(depth)}`;
    } else if (ch === "\n") {
      if (!out.endsWith("\n" + "  ".repeat(depth))) {
        out = out.trimEnd() + `\n${"  ".repeat(depth)}`;
      }
    } else if (ch === " " && out.endsWith(" ")) {
      continue;
    } else {
      out += ch;
    }
  }
  return out.replace(/\n{3,}/g, "\n\n").trim();
}

export const FORMAT_SAMPLES: Record<FormatLang, string> = {
  sql: "SELECT id, name, email, SUM(total) AS spend FROM users INNER JOIN orders ON orders.user_id = users.id WHERE users.active = true AND orders.created_at >= '2026-01-01' GROUP BY id, name, email ORDER BY spend DESC LIMIT 25;",
  html: "<div class=\"card\"><h2>Zero Upload</h2><p>Fast <strong>local</strong> tools.</p><img src=\"logo.png\" alt=\"logo\"><ul><li>One</li><li>Two</li></ul></div>",
  css: ".panel { border: 3px solid #111; background: #fff; padding: 16px; } .panel:hover { background: #f2ef13; color: #111; }",
  javascript: "export function greet(name){const msg=\"Hello, \"+name;if(name){console.log(msg);}return {msg,ok:true};}",
};

// ─── Offline .gitignore Templates ────────────────────────────────────────────
export const GITIGNORE_TEMPLATES: { id: string; label: string; content: string }[] = [
  {
    id: "node",
    label: "Node.js",
    content: "node_modules/\nnpm-debug.log*\nyarn-debug.log*\nyarn-error.log*\npnpm-debug.log*\n.env\n.env.*.local\ndist/\ncoverage/",
  },
  {
    id: "nextjs",
    label: "Next.js",
    content: ".next/\nout/\nnext-env.d.ts\n.vercel/\n*.tsbuildinfo",
  },
  {
    id: "python",
    label: "Python",
    content: "__pycache__/\n*.py[cod]\n*$py.class\n.venv/\nvenv/\nenv/\n.pytest_cache/\n.mypy_cache/\ndist/\nbuild/\n*.egg-info/",
  },
  {
    id: "go",
    label: "Go",
    content: "bin/\n*.exe\n*.test\n*.out\nvendor/\ncoverage.txt",
  },
  {
    id: "rust",
    label: "Rust",
    content: "target/\n**/*.rs.bk\nCargo.lock",
  },
  {
    id: "java",
    label: "Java",
    content: "*.class\n*.jar\n*.war\n*.ear\ntarget/\n.gradle/\nbuild/",
  },
  {
    id: "swift",
    label: "Swift / Xcode",
    content: ".build/\nDerivedData/\n*.xcodeproj/xcuserdata/\n*.xcworkspace/xcuserdata/\nPods/\n*.ipa",
  },
  {
    id: "macos",
    label: "macOS",
    content: ".DS_Store\n.AppleDouble\n.LSOverride\n._*\n.Spotlight-V100\n.Trashes",
  },
  {
    id: "windows",
    label: "Windows",
    content: "Thumbs.db\nThumbs.db:encryptable\nehthumbs.db\nDesktop.ini\n$RECYCLE.BIN/",
  },
  {
    id: "linux",
    label: "Linux",
    content: "*~\n.fuse_hidden*\n.directory\n.Trash-*\n.nfs*",
  },
  {
    id: "vscode",
    label: "VS Code",
    content: ".vscode/*\n!.vscode/settings.json\n!.vscode/tasks.json\n!.vscode/launch.json\n!.vscode/extensions.json\n*.code-workspace",
  },
  {
    id: "jetbrains",
    label: "JetBrains IDEs",
    content: ".idea/\n*.iml\n*.iws\n*.ipr\ncmake-build-*/",
  },
  {
    id: "docker",
    label: "Docker",
    content: ".dockerignore\ndocker-compose.override.yml\n*.tar",
  },
  {
    id: "terraform",
    label: "Terraform",
    content: "**/.terraform/*\n*.tfstate\n*.tfstate.*\ncrash.log\n*.tfvars\n*.tfvars.json\noverride.tf",
  },
];
