#!/usr/bin/env node
/**
 * Builds self-contained, offline-ready HTML versions of README.md and
 * docs/TAILSCALE_SETUP.md for GitHub Releases and Windows installer packages.
 *
 * Usage:
 *   node scripts/build-docs-html.mjs [--out dist-docs] [--ref v0.1.7]
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
const REPO_URL = (pkg.repository?.url || "https://github.com/gocgirardcb/TerpJar-Public.git")
  .replace(/\.git$/, "");

function parseArgs(argv) {
  const opts = {
    outDir: path.join(ROOT, "dist-docs"),
    ref: `v${pkg.version}`,
  };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--out" && argv[i + 1]) {
      opts.outDir = path.resolve(ROOT, argv[++i]);
    } else if (argv[i] === "--ref" && argv[i + 1]) {
      opts.ref = argv[++i].trim();
    }
  }
  return opts;
}

function escapeHtml(str) {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function slugify(text) {
  return text
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "")
    .replace(/&[a-z]+;/gi, "")
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/ /g, "-");
}

function renderInline(text) {
  const stash = [];
  const hold = (html) => {
    const idx = stash.length;
    stash.push(html);
    return `\u0000${idx}\u0000`;
  };

  // 1. Protect inline code spans first
  let out = text.replace(/`([^`]+)`/g, (_, code) => hold(`<code>${escapeHtml(code)}</code>`));

  // 2. Markdown links [label](url) — process before bold/italic so **[text](url)** works
  out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, url) => {
    const inner = label
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\*([^*]+)\*/g, "<em>$1</em>");
    return hold(`<a href="${url}">${inner}</a>`);
  });

  // 3. Bold and italic
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");

  // 4. Restore stashed tokens (iterate in case links contained stashed code spans)
  let prev;
  do {
    prev = out;
    out = out.replace(/\u0000(\d+)\u0000/g, (_, i) => stash[Number(i)]);
  } while (out !== prev);

  return out;
}

const RAW_BLOCK_TAGS = new Set(["div", "table", "p", "ul", "ol", "pre", "blockquote"]);

function renderMarkdown(md) {
  const lines = md.replace(/\r\n/g, "\n").split("\n");
  const out = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced code blocks
    const fence = trimmed.match(/^```([\w-]*)\s*$/);
    if (fence) {
      const lang = fence[1] ? ` class="language-${escapeHtml(fence[1])}"` : "";
      const buf = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        buf.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++; // closing ```
      out.push(`<pre><code${lang}>${escapeHtml(buf.join("\n"))}</code></pre>`);
      continue;
    }

    // <details> block — may contain Markdown or HTML inside
    if (/^<details\b[^>]*>/i.test(trimmed)) {
      const openTag = trimmed.match(/^<details\b[^>]*>/i)[0];
      const buf = [];
      let depth = 0;
      while (i < lines.length) {
        const cur = lines[i];
        const opens = (cur.match(/<details\b[^>]*>/gi) || []).length;
        const closes = (cur.match(/<\/details>/gi) || []).length;
        depth += opens - closes;
        buf.push(cur);
        i++;
        if (depth <= 0) break;
      }
      const raw = buf.join("\n");
      const inner = raw
        .replace(/^<details\b[^>]*>/i, "")
        .replace(/<\/details>\s*$/i, "")
        .trim();
      const summaryMatch = inner.match(/^<summary\b[^>]*>[\s\S]*?<\/summary>/i);
      if (summaryMatch) {
        const summaryHtml = summaryMatch[0];
        const bodyMd = inner.slice(summaryHtml.length).trim();
        out.push(`${openTag}\n${summaryHtml}\n<div class="details-body">\n${renderMarkdown(bodyMd)}\n</div>\n</details>`);
      } else {
        out.push(raw);
      }
      continue;
    }

    // Raw HTML block tags (<div...>, <table...>, <p...>, etc.)
    const htmlOpen = trimmed.match(/^<([a-z][a-z0-9]*)\b[^>]*>/i);
    if (htmlOpen && RAW_BLOCK_TAGS.has(htmlOpen[1].toLowerCase())) {
      const tag = htmlOpen[1].toLowerCase();
      const openRe = new RegExp(`<${tag}\\b[^>]*>`, "gi");
      const closeRe = new RegExp(`</${tag}>`, "gi");
      const buf = [];
      let depth = 0;
      while (i < lines.length) {
        const cur = lines[i];
        depth += (cur.match(openRe) || []).length;
        depth -= (cur.match(closeRe) || []).length;
        buf.push(cur);
        i++;
        if (depth <= 0) break;
      }
      out.push(buf.join("\n"));
      continue;
    }

    // Horizontal rule
    if (/^[-*_]{3,}\s*$/.test(trimmed)) {
      out.push("<hr />");
      i++;
      continue;
    }

    // ATX Headings
    const heading = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      const level = heading[1].length;
      const rawText = heading[2].trim();
      const id = slugify(rawText);
      out.push(`<h${level} id="${id}">${renderInline(rawText)}</h${level}>`);
      i++;
      continue;
    }

    // Blockquotes
    if (trimmed.startsWith(">")) {
      const buf = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        buf.push(lines[i].trim().replace(/^>\s?/, ""));
        i++;
      }
      out.push(`<blockquote>${renderMarkdown(buf.join("\n"))}</blockquote>`);
      continue;
    }

    // Ordered or unordered list (supports nested sub-lists and indented continuations)
    if (/^(\s*)(\d+\.\s+|[-*+]\s+)/.test(line)) {
      const listLines = [];
      while (i < lines.length) {
        const cur = lines[i];
        if (!cur.trim()) break;
        if (/^(\s*)(\d+\.\s+|[-*+]\s+)/.test(cur) || /^\s{2,}\S/.test(cur)) {
          listLines.push(cur);
          i++;
        } else {
          break;
        }
      }
      out.push(renderList(listLines));
      continue;
    }

    // Paragraph
    const para = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,6}\s|```|[-*_]{3,}\s*$|>\s?|\s*(\d+\.\s+|[-*+]\s+)|<(div|table|p|details|ul|ol|pre|blockquote)\b)/i.test(
        lines[i].trim()
      )
    ) {
      para.push(lines[i].trim());
      i++;
    }
    out.push(`<p>${renderInline(para.join(" "))}</p>`);
  }

  return out.join("\n");
}

function renderList(listLines) {
  const root = { type: null, indent: -1, items: [] };
  const stack = [root];

  for (const raw of listLines) {
    const match = raw.match(/^(\s*)(\d+\.|[-*+])\s+(.*)$/);
    if (!match) {
      // Indented continuation line for the current list item
      const top = stack[stack.length - 1];
      const lastItem = top.items[top.items.length - 1];
      if (lastItem) {
        lastItem.text += `<br />${renderInline(raw.trim())}`;
      }
      continue;
    }

    const indent = match[1].length;
    const type = /\d+\./.test(match[2]) ? "ol" : "ul";
    const text = renderInline(match[3].trim());

    while (stack.length > 1 && indent < stack[stack.length - 1].indent) {
      stack.pop();
    }

    let current = stack[stack.length - 1];
    if (current.type === null || indent > current.indent) {
      const nested = { type, indent, items: [] };
      if (current.type === null) {
        current.type = type;
        current.indent = indent;
      } else {
        const parentItem = current.items[current.items.length - 1];
        if (parentItem) {
          parentItem.children.push(nested);
          stack.push(nested);
          current = nested;
        }
      }
    } else if (current.type !== type && stack.length > 1) {
      stack.pop();
      const sibling = { type, indent, items: [] };
      const parentItem = stack[stack.length - 1].items[stack[stack.length - 1].items.length - 1];
      if (parentItem) {
        parentItem.children.push(sibling);
        stack.push(sibling);
        current = sibling;
      }
    }

    current.items.push({ text, children: [] });
  }

  const serialize = (node) => {
    const itemsHtml = node.items
      .map((item) => {
        const kids = item.children.map(serialize).join("\n");
        return kids ? `<li>${item.text}\n${kids}</li>` : `<li>${item.text}</li>`;
      })
      .join("\n");
    return `<${node.type}>\n${itemsHtml}\n</${node.type}>`;
  };

  return serialize(root);
}

const MIME_BY_EXT = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

function toDataUri(absPath) {
  const ext = path.extname(absPath).toLowerCase();
  const mime = MIME_BY_EXT[ext] || "application/octet-stream";
  const b64 = fs.readFileSync(absPath).toString("base64");
  return `data:${mime};base64,${b64}`;
}

function postProcessHtml(html, { sourceFile, ref, docLinks }) {
  const sourceDir = path.dirname(sourceFile);

  // 1. Embed local images as base64 data URIs
  let out = html.replace(/<img\b([^>]*?)\bsrc="([^"]+)"([^>]*)>/gi, (full, pre, src, post) => {
    if (/^(https?:|data:)/i.test(src)) {
      return full;
    }
    const resolved = path.resolve(sourceDir, src);
    if (!fs.existsSync(resolved)) {
      throw new Error(`Missing image referenced in ${path.relative(ROOT, sourceFile)}: ${src}`);
    }
    const isScreenshot = resolved.includes(`${path.sep}screenshots${path.sep}`);
    const dataUri = toDataUri(resolved);
    const extraClass = isScreenshot ? ' class="screenshot" loading="lazy"' : "";
    return `<img${pre}src="${dataUri}"${post}${extraClass}>`;
  });

  // 2. Rewrite relative links and add target="_blank" to external links
  out = out.replace(/<a\b([^>]*?)\bhref="([^"]+)"([^>]*)>/gi, (full, pre, href, post) => {
    if (href.startsWith("#")) {
      return full;
    }
    if (/^https?:/i.test(href)) {
      if (/\btarget=/i.test(pre + post)) return full;
      return `<a${pre}href="${href}"${post} target="_blank" rel="noopener noreferrer">`;
    }

    const [relPath, hash] = href.split("#");
    const resolved = path.resolve(sourceDir, relPath);
    const repoRel = path.relative(ROOT, resolved).replace(/\\/g, "/");

    // Link between generated sibling HTML docs (e.g. README.html <-> TAILSCALE_SETUP.html)
    if (docLinks[repoRel]) {
      const target = hash ? `${docLinks[repoRel]}#${hash}` : docLinks[repoRel];
      return `<a${pre}href="${target}"${post}>`;
    }

    // Other repo files (e.g. LICENSE, tailscale-app.json) -> GitHub blob URL
    const ghUrl = `${REPO_URL}/blob/${ref}/${repoRel}${hash ? `#${hash}` : ""}`;
    return `<a${pre}href="${ghUrl}"${post} target="_blank" rel="noopener noreferrer">`;
  });

  // 3. Update visible link labels for rewritten sibling docs
  for (const [mdRel, htmlName] of Object.entries(docLinks)) {
    out = out.replaceAll(`>${mdRel}</a>`, `>${htmlName}</a>`);
  }

  return out;
}

function buildHtmlShell({ title, bodyHtml, faviconUri, version, backLink }) {
  const topBar = backLink
    ? `<nav class="topbar" aria-label="Document navigation">
        <a class="back-link" href="${backLink.href}">&larr; ${backLink.label}</a>
        <div class="topbar-right">
          <span class="ver-pill">v${escapeHtml(version)}</span>
          <button type="button" class="theme-btn" id="theme-toggle" aria-label="Toggle light or dark theme">Theme</button>
        </div>
      </nav>`
    : `<nav class="topbar topbar-compact" aria-label="Document controls">
        <span class="ver-pill">TerpJar v${escapeHtml(version)}</span>
        <button type="button" class="theme-btn" id="theme-toggle" aria-label="Toggle light or dark theme">Theme</button>
      </nav>`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
  <link rel="icon" type="image/png" href="${faviconUri}" />
  <style>
    :root {
      --bg: #f2f5f3;
      --surface: #ffffff;
      --surface-2: #e8efea;
      --border: #d4e0d9;
      --text: #13201a;
      --muted: #4b6358;
      --accent: #1d7a56;
      --accent-hover: #145e41;
      --code-bg: #e7eeea;
      --shadow: 0 2px 14px rgba(10, 24, 18, 0.06);
      color-scheme: light;
    }

    @media (prefers-color-scheme: dark) {
      :root:not([data-theme="light"]) {
        --bg: #0a0f0d;
        --surface: #111915;
        --surface-2: #17231d;
        --border: #23332b;
        --text: #e6efe9;
        --muted: #93aa9e;
        --accent: #2fa376;
        --accent-hover: #49be90;
        --code-bg: #18241e;
        --shadow: 0 4px 24px rgba(0, 0, 0, 0.42);
        color-scheme: dark;
      }
    }

    :root[data-theme="dark"] {
      --bg: #0a0f0d;
      --surface: #111915;
      --surface-2: #17231d;
      --border: #23332b;
      --text: #e6efe9;
      --muted: #93aa9e;
      --accent: #2fa376;
      --accent-hover: #49be90;
      --code-bg: #18241e;
      --shadow: 0 4px 24px rgba(0, 0, 0, 0.42);
      color-scheme: dark;
    }

    *, *::before, *::after { box-sizing: border-box; }

    html {
      scroll-behavior: smooth;
    }

    body {
      margin: 0;
      background: var(--bg);
      color: var(--text);
      font-family: system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      font-size: 15px;
      line-height: 1.65;
      -webkit-font-smoothing: antialiased;
    }

    .page {
      max-width: 980px;
      margin: 0 auto;
      padding: 20px 20px 64px;
    }

    .topbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 16px;
    }

    .topbar-right {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .back-link {
      font-weight: 600;
      text-decoration: none;
      color: var(--accent);
      font-size: 14px;
    }
    .back-link:hover { text-decoration: underline; }

    .ver-pill {
      font-size: 12px;
      font-weight: 600;
      color: var(--muted);
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 999px;
      padding: 3px 10px;
    }

    .theme-btn {
      font: inherit;
      font-size: 12.5px;
      font-weight: 600;
      color: var(--text);
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 999px;
      padding: 4px 12px;
      cursor: pointer;
    }
    .theme-btn:hover {
      border-color: var(--accent);
      color: var(--accent);
    }

    .doc {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 36px 40px;
      box-shadow: var(--shadow);
    }

    h1, h2, h3, h4 {
      line-height: 1.28;
      margin-top: 1.5em;
      margin-bottom: 0.6em;
      letter-spacing: -0.015em;
    }

    h1 { font-size: 2rem; margin-top: 0.4em; }
    h2 {
      font-size: 1.4rem;
      padding-bottom: 0.35em;
      border-bottom: 1px solid var(--border);
    }
    h3 { font-size: 1.08rem; margin-top: 0.4em; }

    p { margin: 0.7em 0; }

    a {
      color: var(--accent);
      text-decoration: none;
    }
    a:hover {
      color: var(--accent-hover);
      text-decoration: underline;
    }

    hr {
      border: 0;
      border-top: 1px solid var(--border);
      margin: 28px 0;
    }

    sub {
      font-size: 0.86em;
      line-height: 1.45;
      color: var(--muted);
      vertical-align: baseline;
    }

    ul, ol {
      padding-left: 1.4em;
      margin: 0.6em 0;
    }
    li { margin: 0.35em 0; }
    li > ul, li > ol { margin: 0.25em 0; }

    code {
      font-family: ui-monospace, "Cascadia Code", Consolas, Menlo, monospace;
      font-size: 0.88em;
      background: var(--code-bg);
      padding: 0.14em 0.4em;
      border-radius: 5px;
    }

    pre {
      background: var(--code-bg);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 14px 16px;
      overflow-x: auto;
      line-height: 1.5;
      margin: 0.9em 0;
    }
    pre code {
      background: transparent;
      padding: 0;
      font-size: 0.86em;
    }

    blockquote {
      margin: 1em 0;
      padding: 10px 16px;
      border-left: 3px solid var(--accent);
      background: var(--surface-2);
      border-radius: 0 8px 8px 0;
    }
    blockquote p { margin: 0.3em 0; }

    kbd {
      display: inline-block;
      padding: 2px 6px;
      font-family: ui-monospace, "Cascadia Code", Consolas, monospace;
      font-size: 0.8em;
      font-weight: 600;
      line-height: 1.25;
      color: var(--text);
      background: var(--surface-2);
      border: 1px solid var(--border);
      border-bottom-width: 2px;
      border-radius: 5px;
    }

    table {
      width: 100%;
      border-collapse: separate;
      border-spacing: 12px;
      margin: 0.8em -12px;
    }

    td, th {
      background: var(--surface-2);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 14px 16px;
      vertical-align: top;
    }

    /* Nested shortcut table inside Shortcuts & Data */
    td table {
      border-collapse: collapse;
      border-spacing: 0;
      margin: 0.4em 0 0;
    }
    td table td {
      background: transparent;
      border: 0;
      border-bottom: 1px solid var(--border);
      border-radius: 0;
      padding: 7px 8px 7px 0;
    }
    td table tr:last-child td { border-bottom: 0; }
    td table td:first-child { white-space: nowrap; padding-right: 14px; }

    img { max-width: 100%; height: auto; }

    img.screenshot {
      border-radius: 8px;
      border: 1px solid var(--border);
      cursor: zoom-in;
      transition: transform 0.15s ease, box-shadow 0.15s ease;
    }
    img.screenshot:hover {
      box-shadow: 0 4px 18px rgba(0, 0, 0, 0.2);
    }

    details {
      margin: 0.9em 0;
      padding: 10px 14px;
      background: var(--surface-2);
      border: 1px solid var(--border);
      border-radius: 10px;
    }
    td details {
      background: var(--surface);
      margin-top: 0.7em;
    }
    summary {
      cursor: pointer;
      list-style: disclosure-closed inside;
    }
    details[open] > summary {
      list-style: disclosure-open inside;
      margin-bottom: 8px;
    }
    .details-body > :first-child { margin-top: 0; }
    .details-body > :last-child { margin-bottom: 0; }

    /* Lightbox for screenshots */
    .lightbox {
      position: fixed;
      inset: 0;
      background: rgba(6, 10, 8, 0.88);
      display: none;
      align-items: center;
      justify-content: center;
      padding: 24px;
      z-index: 9999;
      cursor: zoom-out;
    }
    .lightbox.open { display: flex; }
    .lightbox img {
      max-width: 96vw;
      max-height: 92vh;
      border-radius: 10px;
      box-shadow: 0 12px 48px rgba(0, 0, 0, 0.65);
    }

    @media (max-width: 720px) {
      .page { padding: 12px 10px 40px; }
      .doc { padding: 20px 18px; border-radius: 10px; }
      table, tbody, tr, td { display: block; width: 100% !important; }
      table { margin: 0.8em 0; border-spacing: 0; }
      td { margin-bottom: 12px; }
      td table { display: table; }
      td table tbody { display: table-row-group; }
      td table tr { display: table-row; }
      td table td { display: table-cell; width: auto !important; margin-bottom: 0; }
    }

    @media print {
      .topbar, .lightbox { display: none !important; }
      body { background: #fff; color: #000; }
      .doc { border: 0; box-shadow: none; padding: 0; }
    }
  </style>
</head>
<body>
  <div class="page">
    ${topBar}
    <main class="doc">
${bodyHtml}
    </main>
  </div>
  <div class="lightbox" id="lightbox" role="dialog" aria-label="Enlarged screenshot">
    <img id="lightbox-img" alt="" />
  </div>
  <script>
    (function () {
      var root = document.documentElement;
      var btn = document.getElementById("theme-toggle");
      var mq = window.matchMedia("(prefers-color-scheme: dark)");

      function currentTheme() {
        return root.getAttribute("data-theme") || (mq.matches ? "dark" : "light");
      }
      function updateBtn() {
        btn.textContent = currentTheme() === "dark" ? "Light mode" : "Dark mode";
      }
      updateBtn();
      btn.addEventListener("click", function () {
        var next = currentTheme() === "dark" ? "light" : "dark";
        root.setAttribute("data-theme", next);
        updateBtn();
      });

      var lb = document.getElementById("lightbox");
      var lbImg = document.getElementById("lightbox-img");
      document.querySelectorAll("img.screenshot").forEach(function (img) {
        img.addEventListener("click", function () {
          lbImg.src = img.src;
          lbImg.alt = img.alt;
          lb.classList.add("open");
        });
      });
      lb.addEventListener("click", function () { lb.classList.remove("open"); });
      document.addEventListener("keydown", function (e) {
        if (e.key === "Escape") lb.classList.remove("open");
      });
    })();
  </script>
</body>
</html>
`;
}

function main() {
  const { outDir, ref } = parseArgs(process.argv.slice(2));
  fs.mkdirSync(outDir, { recursive: true });

  const faviconUri = toDataUri(path.join(ROOT, "build/128x128@2x.png"));
  const docLinks = {
    "README.md": "README.html",
    "docs/TAILSCALE_SETUP.md": "TAILSCALE_SETUP.html",
  };

  const docs = [
    {
      source: path.join(ROOT, "README.md"),
      output: path.join(outDir, "README.html"),
      title: `TerpJar v${pkg.version} — README`,
      backLink: null,
    },
    {
      source: path.join(ROOT, "docs/TAILSCALE_SETUP.md"),
      output: path.join(outDir, "TAILSCALE_SETUP.html"),
      title: `TerpJar v${pkg.version} — Tailscale Setup & Mobile Access Guide`,
      backLink: { href: "README.html", label: "Back to TerpJar README" },
    },
  ];

  for (const doc of docs) {
    const md = fs.readFileSync(doc.source, "utf8");
    const rawHtml = renderMarkdown(md);
    const bodyHtml = postProcessHtml(rawHtml, {
      sourceFile: doc.source,
      ref,
      docLinks,
    });
    const fullHtml = buildHtmlShell({
      title: doc.title,
      bodyHtml,
      faviconUri,
      version: pkg.version,
      backLink: doc.backLink,
    });
    fs.writeFileSync(doc.output, fullHtml, "utf8");
    const kb = (Buffer.byteLength(fullHtml, "utf8") / 1024).toFixed(1);
    console.log(`Built ${path.relative(ROOT, doc.output)} (${kb} KB)`);
  }
}

main();
