const escapeHtml = (text) =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const sanitizeLegacyHtml = (html) =>
  html
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
    .replace(/\son\w+=(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");

const isLegacyHtml = (text) =>
  /^\s*<(p|h[1-6]|ul|ol|blockquote|pre|div|table|figure)\b/i.test(text || "");

const isSafeUrl = (url) => /^(https?:\/\/|\/|#)/i.test((url || "").trim());

const parseImageMeta = (rawAlt) => {
  const parts = (rawAlt || "").split("|");
  const maybeLayout =
    parts.length > 1 ? parts[parts.length - 1].trim().toLowerCase() : "";
  const allowedLayouts = new Set(["center", "full", "left", "right"]);

  if (allowedLayouts.has(maybeLayout)) {
    return {
      alt: parts.slice(0, -1).join("|").trim(),
      layout: maybeLayout,
    };
  }
  return {
    alt: (rawAlt || "").trim(),
    layout: "center",
  };
};

const buildImageHtml = (rawAlt, rawUrl, asFigure = false) => {
  const url = (rawUrl || "").trim();
  const { alt, layout } = parseImageMeta(rawAlt);
  if (!isSafeUrl(url)) return escapeHtml(alt);

  const safeAlt = escapeHtml(alt || "Imagen");
  const safeUrl = escapeHtml(url);
  if (asFigure) {
    const caption = alt ? `<figcaption>${safeAlt}</figcaption>` : "";
    return `<figure class="md-figure md-figure--${layout}"><img src="${safeUrl}" alt="${safeAlt}" loading="lazy" class="md-inline-img" />${caption}</figure>`;
  }
  return `<img src="${safeUrl}" alt="${safeAlt}" loading="lazy" class="md-inline-img md-img--${layout}" />`;
};

export const slugify = (text) =>
  (text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

export const stripMarkdown = (text) => {
  if (!text) return "";
  if (isLegacyHtml(text)) {
    return text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  }
  return text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, (_, alt) => parseImageMeta(alt).alt)
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/<\/?u>/gi, "")
    .replace(/^#{1,6}\s*/gm, "")
    .replace(/^>\s?/gm, "")
    .replace(/^[-*+]\s+/gm, "")
    .replace(/^\d+\.\s+/gm, "")
    .replace(/[|*_~-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
};

export const computeReadingStats = (text) => {
  const raw = text || "";
  const plain = stripMarkdown(raw);
  const words = plain ? plain.split(/\s+/).filter(Boolean).length : 0;
  const characters = raw.length;
  const readingMinutes = words > 0 ? Math.max(1, Math.ceil(words / 200)) : 0;
  return { words, characters, readingMinutes };
};

const formatInline = (rawText) => {
  const tokens = [];
  // Marcador sin guiones bajos ni asteriscos para no colisionar con *...* o _..._
  const storeToken = (html) => {
    const idx = tokens.length;
    tokens.push(html);
    return `%%%MDTOK${idx}%%%`;
  };

  let text = escapeHtml(rawText);

  text = text.replace(/`([^`\n]+)`/g, (_, code) =>
    storeToken(`<code>${code}</code>`)
  );

  // Imágenes antes que enlaces: ![alt](url) o ![alt|layout](url)
  text = text.replace(/!\[([^\]]*)\]\(([^\n)]+)\)/g, (_, alt, url) =>
    storeToken(buildImageHtml(alt, url, false))
  );

  // Enlaces: [label](url)
  text = text.replace(/\[([^\]]+)\]\(([^\n)]+)\)/g, (_, label, url) => {
    const cleanUrl = url.trim();
    const safeUrl = isSafeUrl(cleanUrl) ? cleanUrl : "#";
    return storeToken(
      `<a href="${safeUrl}" target="_blank" rel="noreferrer">${label}</a>`
    );
  });

  // Subrayado explícito <u>...</u>
  text = text.replace(/&lt;u&gt;([\s\S]*?)&lt;\/u&gt;/gi, "<u>$1</u>");

  // Negrita, tachado y cursiva
  text = text.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
  text = text.replace(/__([^_\n]+)__/g, "<strong>$1</strong>");
  text = text.replace(/~~([^~\n]+)~~/g, "<del>$1</del>");
  text = text.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>");
  text = text.replace(/(^|[^_])_([^_\n]+)_(?!_)/g, "$1<em>$2</em>");

  return text.replace(/%%%MDTOK(\d+)%%%/g, (_, idx) => tokens[Number(idx)]);
};

const splitTableRow = (line) => {
  let trimmed = line.trim();
  if (trimmed.startsWith("|")) trimmed = trimmed.slice(1);
  if (trimmed.endsWith("|")) trimmed = trimmed.slice(0, -1);
  return trimmed.split("|").map((cell) => cell.trim());
};

const isTableDivider = (line) => {
  const cells = splitTableRow(line);
  return (
    cells.length > 0 &&
    cells.every((cell) => /^:?-{3,}:?$/.test(cell))
  );
};

const isStandaloneImageLine = (line) =>
  /^!\[([^\]]*)\]\(([^\n)]+)\)$/.test((line || "").trim());

const isBlockBoundary = (line, nextLine = "") => {
  const trimmed = line.trim();
  if (!trimmed) return true;
  if (/^%%%CODEBLOCK\d+%%%$/.test(trimmed)) return true;
  if (isStandaloneImageLine(trimmed)) return true;
  if (/^#{1,4}\s+.+$/.test(line)) return true;
  if (/^(-{3,}|\*{3,})$/.test(trimmed)) return true;
  if (/^>\s?/.test(line)) return true;
  if (/^[-*+]\s+/.test(line)) return true;
  if (/^\d+\.\s+/.test(line)) return true;
  if (line.includes("|") && nextLine && isTableDivider(nextLine)) return true;
  return false;
};

export const renderMarkdownToHtml = (source) => {
  if (!source || !source.trim()) return "";
  if (isLegacyHtml(source)) {
    return sanitizeLegacyHtml(source);
  }

  const normalized = source.replace(/\r\n?/g, "\n");
  const codeBlocks = [];

  const withPlaceholders = normalized.replace(
    /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g,
    (_, lang, code) => {
      const idx = codeBlocks.length;
      const langClass = lang ? ` class="language-${escapeHtml(lang)}"` : "";
      codeBlocks.push(
        `<pre><code${langClass}>${escapeHtml(code.replace(/\n$/, ""))}</code></pre>`
      );
      return `\n%%%CODEBLOCK${idx}%%%\n`;
    }
  );

  const lines = withPlaceholders.split("\n");
  const htmlParts = [];
  let i = 0;

  while (i < lines.length) {
    const startI = i;
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    const codeMatch = trimmed.match(/^%%%CODEBLOCK(\d+)%%%$/);
    if (codeMatch) {
      htmlParts.push(codeBlocks[Number(codeMatch[1])]);
      i += 1;
      continue;
    }

    const standaloneImgMatch = trimmed.match(/^!\[([^\]]*)\]\(([^\n)]+)\)$/);
    if (standaloneImgMatch) {
      htmlParts.push(
        buildImageHtml(standaloneImgMatch[1], standaloneImgMatch[2], true)
      );
      i += 1;
      continue;
    }

    // Tablas Markdown
    if (
      line.includes("|") &&
      i + 1 < lines.length &&
      isTableDivider(lines[i + 1])
    ) {
      const headers = splitTableRow(line);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].includes("|") && lines[i].trim()) {
        rows.push(splitTableRow(lines[i]));
        i += 1;
      }
      const thead = `<thead><tr>${headers
        .map((h) => `<th>${formatInline(h)}</th>`)
        .join("")}</tr></thead>`;
      const tbody = rows.length
        ? `<tbody>${rows
            .map(
              (row) =>
                `<tr>${headers
                  .map((_, idx) => `<td>${formatInline(row[idx] ?? "")}</td>`)
                  .join("")}</tr>`
            )
            .join("")}</tbody>`
        : "";
      htmlParts.push(`<div class="md-table-wrap"><table>${thead}${tbody}</table></div>`);
      continue;
    }

    const headingMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      htmlParts.push(
        `<h${level}>${formatInline(headingMatch[2].trim())}</h${level}>`
      );
      i += 1;
      continue;
    }

    if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
      htmlParts.push("<hr />");
      i += 1;
      continue;
    }

    if (/^>\s?/.test(line)) {
      const quoteLines = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        quoteLines.push(formatInline(lines[i].replace(/^>\s?/, "")));
        i += 1;
      }
      htmlParts.push(`<blockquote><p>${quoteLines.join("<br />")}</p></blockquote>`);
      continue;
    }

    if (/^[-*+]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^[-*+]\s+/.test(lines[i])) {
        items.push(`<li>${formatInline(lines[i].replace(/^[-*+]\s+/, ""))}</li>`);
        i += 1;
      }
      htmlParts.push(`<ul>${items.join("")}</ul>`);
      continue;
    }

    if (/^\d+\.\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i])) {
        items.push(`<li>${formatInline(lines[i].replace(/^\d+\.\s+/, ""))}</li>`);
        i += 1;
      }
      htmlParts.push(`<ol>${items.join("")}</ol>`);
      continue;
    }

    const paraLines = [];
    while (
      i < lines.length &&
      !isBlockBoundary(lines[i], lines[i + 1] || "")
    ) {
      paraLines.push(formatInline(lines[i]));
      i += 1;
    }

    if (paraLines.length > 0) {
      htmlParts.push(`<p>${paraLines.join("<br />")}</p>`);
    }

    // Garantiza progreso del cursor ante cualquier entrada atípica
    if (i === startI) {
      htmlParts.push(`<p>${formatInline(line)}</p>`);
      i += 1;
    }
  }

  return htmlParts.join("\n");
};

// --- Helpers inteligentes de formato tipo procesador de textos ---
const findEnclosingSpanOnLine = (text, start, end, openToken, closeToken, singleStarOnly = false) => {
  const lineStart = text.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
  const rawLineEnd = text.indexOf("\n", end);
  const lineEnd = rawLineEnd === -1 ? text.length : rawLineEnd;
  const line = text.slice(lineStart, lineEnd);
  const relStart = start - lineStart;
  const relEnd = end - lineStart;

  const escapedOpen = openToken.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const escapedClose = closeToken.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = singleStarOnly
    ? new RegExp(`(^|[^*])(${escapedOpen})([^*\\n]+?)(${escapedClose})(?!\\*)`, "g")
    : new RegExp(`(${escapedOpen})([^\\n]*?)(${escapedClose})`, "g");

  let match;
  while ((match = pattern.exec(line)) !== null) {
    const prefixPad = singleStarOnly ? match[1].length : 0;
    const matchOpenStart = lineStart + match.index + prefixPad;
    const matchCloseEnd =
      matchOpenStart +
      openToken.length +
      (singleStarOnly ? match[3].length : match[2].length) +
      closeToken.length;

    if (relStart >= match.index + prefixPad && relEnd <= matchCloseEnd - lineStart) {
      return { outerStart: matchOpenStart, outerEnd: matchCloseEnd };
    }
  }
  return null;
};

export const detectActiveFormats = (content, selStart = 0, selEnd = 0) => {
  const text = content || "";
  const start = Math.max(0, Math.min(selStart, text.length));
  const end = Math.max(start, Math.min(selEnd, text.length));

  const lineStart = text.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
  const rawLineEnd = text.indexOf("\n", start);
  const lineEnd = rawLineEnd === -1 ? text.length : rawLineEnd;
  const currentLine = text.slice(lineStart, lineEnd);

  const selected = text.slice(start, end);
  const checkInline = (openTok, closeTok, singleStarOnly = false) => {
    if (
      selected.length >= openTok.length + closeTok.length &&
      selected.startsWith(openTok) &&
      selected.endsWith(closeTok)
    ) {
      return true;
    }
    if (
      text.slice(Math.max(0, start - openTok.length), start) === openTok &&
      text.slice(end, end + closeTok.length) === closeTok
    ) {
      if (singleStarOnly) {
        const beforeExtra = text[start - openTok.length - 1];
        const afterExtra = text[end + closeTok.length];
        if (beforeExtra === "*" || afterExtra === "*") return false;
      }
      return true;
    }
    return Boolean(
      findEnclosingSpanOnLine(text, start, end, openTok, closeTok, singleStarOnly)
    );
  };

  return {
    h1: /^#\s/.test(currentLine),
    h2: /^##\s/.test(currentLine),
    h3: /^###\s/.test(currentLine),
    list: /^[-*+]\s/.test(currentLine),
    olist: /^\d+\.\s/.test(currentLine),
    quote: /^>\s/.test(currentLine),
    bold: checkInline("**", "**"),
    italic: checkInline("*", "*", true),
    underline: checkInline("<u>", "</u>"),
    strike: checkInline("~~", "~~"),
  };
};

export const applyMarkdownFormat = (content, selStart, selEnd, tool) => {
  const text = content || "";
  const start = Math.max(0, Math.min(selStart ?? text.length, text.length));
  const end = Math.max(start, Math.min(selEnd ?? text.length, text.length));
  const before = text.slice(0, start);
  const selected = text.slice(start, end);
  const after = text.slice(end);

  if (tool.blockSnippet) {
    const needsLeading = before.length > 0 && !before.endsWith("\n");
    const prefix = needsLeading ? "\n\n" : "";
    const snippet = `${prefix}${tool.blockSnippet}\n`;
    const nextContent = `${before}${snippet}${after}`;
    const caret = start + snippet.length;
    return { nextContent, nextStart: caret, nextEnd: caret };
  }

  if (tool.codeBlock) {
    if (selected && !selected.includes("\n")) {
      const wrapped =
        selected.startsWith("`") && selected.endsWith("`") && selected.length >= 2
          ? selected.slice(1, -1)
          : `\`${selected}\``;
      const nextContent = `${before}${wrapped}${after}`;
      return { nextContent, nextStart: start, nextEnd: start + wrapped.length };
    }
    const body = selected || tool.placeholder;
    const needsLeading = before.length > 0 && !before.endsWith("\n");
    const prefix = needsLeading ? "\n```\n" : "```\n";
    const snippet = `${prefix}${body}\n\`\`\``;
    return {
      nextContent: `${before}${snippet}${after}`,
      nextStart: start + prefix.length,
      nextEnd: start + prefix.length + body.length,
    };
  }

  const openTok = tool.wrapStart || tool.wrap;
  const closeTok = tool.wrapEnd || tool.wrap;

  if (openTok && closeTok) {
    const singleStarOnly = openTok === "*";

    // 1. La selección incluye las marcas: retirarlas
    if (
      selected.length >= openTok.length + closeTok.length &&
      selected.startsWith(openTok) &&
      selected.endsWith(closeTok)
    ) {
      const unwrapped = selected.slice(openTok.length, selected.length - closeTok.length);
      return {
        nextContent: `${before}${unwrapped}${after}`,
        nextStart: start,
        nextEnd: start + unwrapped.length,
      };
    }

    // 2. Las marcas rodean inmediatamente a la selección: retirarlas
    if (
      before.endsWith(openTok) &&
      after.startsWith(closeTok) &&
      (!singleStarOnly ||
        (before[before.length - openTok.length - 1] !== "*" &&
          after[closeTok.length] !== "*"))
    ) {
      const newBefore = before.slice(0, before.length - openTok.length);
      const newAfter = after.slice(closeTok.length);
      return {
        nextContent: `${newBefore}${selected}${newAfter}`,
        nextStart: start - openTok.length,
        nextEnd: end - openTok.length,
      };
    }

    // 3. El cursor está dentro de un formato activo en la línea: retirar marcas
    const span = findEnclosingSpanOnLine(
      text,
      start,
      end,
      openTok,
      closeTok,
      singleStarOnly
    );
    if (span) {
      const inner = text.slice(
        span.outerStart + openTok.length,
        span.outerEnd - closeTok.length
      );
      const nextContent = `${text.slice(0, span.outerStart)}${inner}${text.slice(
        span.outerEnd
      )}`;
      const delta = Math.max(0, start - (span.outerStart + openTok.length));
      const newCaret = span.outerStart + Math.min(delta, inner.length);
      return { nextContent, nextStart: newCaret, nextEnd: newCaret };
    }

    // 4. Envolver selección o insertar marcador con placeholder seleccionado
    const inner = selected || tool.placeholder;
    const snippet = `${openTok}${inner}${closeTok}`;
    return {
      nextContent: `${before}${snippet}${after}`,
      nextStart: start + openTok.length,
      nextEnd: start + openTok.length + inner.length,
    };
  }

  // Formato a nivel de línea (H1/H2/H3, Lista, Cita)
  if (tool.prefix) {
    const lineStart = text.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
    const rawLineEnd = text.indexOf("\n", end);
    const lineEnd = rawLineEnd === -1 ? text.length : rawLineEnd;
    const blockText = text.slice(lineStart, lineEnd);
    const blockLines = blockText.split("\n");
    const isHeading = /^#{1,3}\s$/.test(tool.prefix);

    let updatedLines;
    if (isHeading) {
      updatedLines = blockLines.map((ln) => {
        if (ln.startsWith(tool.prefix)) {
          return ln.slice(tool.prefix.length);
        }
        if (/^#{1,4}\s/.test(ln)) {
          return ln.replace(/^#{1,4}\s+/, tool.prefix);
        }
        return `${tool.prefix}${ln || tool.placeholder}`;
      });
    } else {
      const allPrefixed = blockLines.every((ln) => ln.startsWith(tool.prefix));
      updatedLines = blockLines.map((ln) => {
        if (allPrefixed) {
          return ln.slice(tool.prefix.length);
        }
        if (!ln.trim() && blockLines.length === 1) {
          return `${tool.prefix}${tool.placeholder}`;
        }
        return ln.startsWith(tool.prefix) ? ln : `${tool.prefix}${ln}`;
      });
    }

    const replaced = updatedLines.join("\n");
    const nextContent = `${text.slice(0, lineStart)}${replaced}${text.slice(lineEnd)}`;
    return {
      nextContent,
      nextStart: lineStart + replaced.length,
      nextEnd: lineStart + replaced.length,
    };
  }

  return { nextContent: text, nextStart: start, nextEnd: end };
};
