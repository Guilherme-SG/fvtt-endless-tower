import * as fs from "node:fs";
import * as path from "node:path";

const CRITICAL_TABLES_DIR = path.resolve(process.cwd(), "data/tables/critical");

const TABLE_SPECS = [
  {
    prefix: "fvtt-RollTable-sucesso-cortante-",
    variant: "is-hit",
    badge: "✦ ACERTO CRÍTICO · CORTANTE",
  },
  {
    prefix: "fvtt-RollTable-sucesso-impactante-",
    variant: "is-hit",
    badge: "✦ ACERTO CRÍTICO · IMPACTANTE",
  },
  {
    prefix: "fvtt-RollTable-sucesso-perfurante-",
    variant: "is-hit",
    badge: "✦ ACERTO CRÍTICO · PERFURANTE",
  },
  {
    prefix: "fvtt-RollTable-sucesso-magico-",
    variant: "is-hit",
    badge: "✦ ACERTO CRÍTICO · MÁGICO",
  },
  {
    prefix: "fvtt-RollTable-falha-a-distancia-",
    variant: "is-fumble",
    badge: "✧ FALHA CRÍTICA · À DISTÂNCIA",
  },
  {
    prefix: "fvtt-RollTable-falha-corpo-a-corpo-",
    variant: "is-fumble",
    badge: "✧ FALHA CRÍTICA · CORPO A CORPO",
  },
  {
    prefix: "fvtt-RollTable-falha-desarmada_arma-natural-",
    variant: "is-fumble",
    badge: "✧ FALHA CRÍTICA · DESARMADA",
  },
  {
    prefix: "fvtt-RollTable-falha-magica-",
    variant: "is-fumble",
    badge: "✧ FALHA CRÍTICA · MÁGICA",
  },
];

function resolveTableSpec(filename) {
  const match = TABLE_SPECS.find((spec) => filename.startsWith(spec.prefix));
  if (!match) {
    throw new Error(`Unrecognized critical RollTable filename: ${filename}`);
  }
  return match;
}

function normalizeText(html) {
  return (html || "")
    .replace(/<\/?(?:br|p|h3|div|li|tr|td|th|ul|ol|table|thead|tbody|header)\b[^>]*>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function extractImageMeta(html) {
  const match = (html || "").match(/<img\b([^>]*)>/i);
  if (!match) return null;
  const attrs = match[1];
  const srcMatch = attrs.match(/\bsrc\s*=\s*"([^"]*)"/i) || attrs.match(/\bsrc\s*=\s*'([^']*)'/i);
  const altMatch = attrs.match(/\balt\s*=\s*"([^"]*)"/i) || attrs.match(/\balt\s*=\s*'([^']*)'/i);
  return {
    src: srcMatch ? srcMatch[1] : null,
    alt: altMatch ? altMatch[1] : null,
  };
}

function buildMediaHtml(imgMeta) {
  if (!imgMeta || !imgMeta.src) return "";
  const altAttr = imgMeta.alt !== null ? ` alt="${imgMeta.alt}"` : "";
  return `<div class="et-card-media"><img src="${imgMeta.src}"${altAttr} /></div>`;
}

function stripInlineArtifacts(rawHtml) {
  let html = rawHtml || "";
  html = html.replace(/<p\b[^>]*>\s*(?:<br\s*\/?>\s*)*<\/p>/gi, "");

  let prev;
  do {
    prev = html;
    html = html.replace(/<span\b[^>]*>([\s\S]*?)<\/span>/gi, "$1");
  } while (html !== prev);

  html = html.replace(/\s+style\s*=\s*"[^"]*"/gi, "").replace(/\s+style\s*=\s*'[^']*'/gi, "");
  html = html.replace(/<br\s*\/?>\s*<\/p>/gi, "</p>");
  html = html.replace(/(?:<br\s*\/?>\s*)+$/gi, "").trim();
  return html;
}

function cleanLoreHtml(rawHtml) {
  let html = stripInlineArtifacts(rawHtml);
  html = html.replace(/^\s*<em>([\s\S]*)<\/em>\s*$/i, "$1");
  html = html.replace(/^<p\b[^>]*>/i, "").replace(/<\/p>$/i, "").trim();
  return html;
}

function cleanMechanicHtml(rawHtml) {
  const html = stripInlineArtifacts(rawHtml);
  if (!html) return "";

  if (/^<(?:p|ul|table|ol)\b/i.test(html)) {
    return html;
  }

  const parts = html
    .split(/<br\s*\/?>\s*<br\s*\/?>/i)
    .map((segment) => segment.trim())
    .filter(Boolean);

  return parts
    .map((segment) => (/^<(?:p|ul|table|ol)\b/i.test(segment) ? segment : `<p>${segment}</p>`))
    .join("");
}

function formatEntryDescription(entry, spec, filename) {
  const original = entry.description || "";
  const isModernCard = /^\s*<div\b[^>]*class="[^"]*\bet-critical-table-card\b/i.test(original);

  let loreHtml = "";
  let mechanicInner = "";
  let mediaHtml = "";
  let baselineBodyForDiff = "";

  if (isModernCard) {
    const withoutBadge = original.replace(
      /<div class="et-card-badge-row">[\s\S]*?<\/div>/i,
      ""
    );
    const loreMatch = withoutBadge.match(/<p class="et-card-lore">([\s\S]*?)<\/p>/i);
    const mechanicMatch = withoutBadge.match(/<div class="et-card-mechanic">([\s\S]*?)<\/div>/i);
    const mediaMatch = withoutBadge.match(/<div class="et-card-media">([\s\S]*?)<\/div>/i);

    if (!mechanicMatch) {
      throw new Error(`Modern card missing .et-card-mechanic in ${filename}:${entry.name}`);
    }

    if (loreMatch) {
      const loreClean = cleanLoreHtml(loreMatch[1]);
      loreHtml = `<p class="et-card-lore">${loreClean}</p>`;
    }

    mechanicInner = cleanMechanicHtml(mechanicMatch[1]);
    if (!mechanicInner) {
      throw new Error(`Empty mechanic content in ${filename}:${entry.name}`);
    }

    if (mediaMatch) {
      const imgMeta = extractImageMeta(mediaMatch[1]);
      if (!imgMeta || !imgMeta.src) {
        throw new Error(`Invalid .et-card-media img in ${filename}:${entry.name}`);
      }
      mediaHtml = buildMediaHtml(imgMeta);
    }

    baselineBodyForDiff = withoutBadge;
  } else {
    const h3Match = original.match(/^\s*<h3\b[^>]*>([\s\S]*?)<\/h3>/i);
    if (h3Match) {
      const extractedTitle = h3Match[1].trim();
      if (!entry.name || !entry.name.trim()) {
        entry.name = extractedTitle;
      }
    }

    let middle = h3Match ? original.slice(h3Match[0].length) : original;
    baselineBodyForDiff = middle;

    const imgBlockMatch = middle.match(/(?:<div\b[^>]*>\s*)?<img\b([^>]*)>(?:\s*<\/div>)?\s*$/i);
    if (imgBlockMatch) {
      const imgMeta = extractImageMeta(imgBlockMatch[0]);
      if (!imgMeta || !imgMeta.src) {
        throw new Error(`Invalid trailing img tag in ${filename}:${entry.name}`);
      }
      mediaHtml = buildMediaHtml(imgMeta);
      middle = middle.slice(0, imgBlockMatch.index);
    }

    const emMatch = middle.match(/^\s*<p\b[^>]*>\s*<em>([\s\S]*?)<\/em>\s*<\/p>/i);
    if (emMatch) {
      const emText = cleanLoreHtml(emMatch[1]);
      const restHtml = cleanMechanicHtml(middle.slice(emMatch[0].length));

      if (!restHtml) {
        mechanicInner = `<p>${emText}</p>`;
      } else {
        loreHtml = `<p class="et-card-lore">${emText}</p>`;
        mechanicInner = restHtml;
      }
    } else {
      mechanicInner = cleanMechanicHtml(middle);
    }

    if (!mechanicInner) {
      throw new Error(`Unable to extract mechanical body in ${filename}:${entry.name}`);
    }
  }

  const nextDescription = `<div class="et-critical-table-card ${spec.variant}"><div class="et-card-badge-row"><span class="et-card-badge">${spec.badge}</span></div>${loreHtml}<div class="et-card-mechanic">${mechanicInner}</div>${mediaHtml}</div>`;

  // Integrity guardrails before returning
  if (!entry.name || !entry.name.trim()) {
    throw new Error(`Empty result.name after formatting in ${filename}`);
  }
  if (/<h3\b|<header\b/i.test(nextDescription)) {
    throw new Error(`Forbidden <h3> or <header> remained in ${filename}:${entry.name}`);
  }
  if (/\bstyle\s*=\s*["']/i.test(nextDescription)) {
    throw new Error(`Forbidden inline style= remained in ${filename}:${entry.name}`);
  }
  if (/<p class="et-card-lore">\s*<p\b/i.test(nextDescription)) {
    throw new Error(`Nested <p> inside .et-card-lore in ${filename}:${entry.name}`);
  }
  if (/#[0-9a-fA-F]{3,8}(?![a-zA-Z0-9_-])/.test(nextDescription)) {
    throw new Error(`Forbidden hardcoded hex color remained in ${filename}:${entry.name}`);
  }

  const beforeText = normalizeText(baselineBodyForDiff);
  const afterText = normalizeText(
    nextDescription.replace(/<div class="et-card-badge-row">[\s\S]*?<\/div>/i, "")
  );
  if (beforeText !== afterText) {
    throw new Error(
      `Text integrity mismatch in ${filename}:${entry.name}\n  BEFORE: ${beforeText}\n  AFTER:  ${afterText}`
    );
  }

  const beforeImg = JSON.stringify(extractImageMeta(original));
  const afterImg = JSON.stringify(extractImageMeta(nextDescription));
  if (beforeImg !== afterImg) {
    throw new Error(
      `Media integrity mismatch in ${filename}:${entry.name}\n  BEFORE: ${beforeImg}\n  AFTER:  ${afterImg}`
    );
  }

  return nextDescription;
}

function main() {
  const isCheckOnly = process.argv.includes("--check");
  if (!fs.existsSync(CRITICAL_TABLES_DIR)) {
    throw new Error(`Critical tables directory not found: ${CRITICAL_TABLES_DIR}`);
  }

  const files = fs
    .readdirSync(CRITICAL_TABLES_DIR)
    .filter((f) => f.endsWith(".json"))
    .sort();

  const stagedWrites = [];
  const dirtyFiles = [];
  let totalEntries = 0;

  for (const filename of files) {
    const filePath = path.join(CRITICAL_TABLES_DIR, filename);
    const raw = fs.readFileSync(filePath, "utf8");
    const eol = raw.includes("\r\n") ? "\r\n" : "\n";
    const trailingNewline = raw.endsWith("\n");
    const data = JSON.parse(raw);
    const spec = resolveTableSpec(filename);

    data.description = "";

    for (const entry of data.results || []) {
      totalEntries++;
      entry.description = formatEntryDescription(entry, spec, filename);
    }

    let formatted = JSON.stringify(data, null, 2);
    if (eol === "\r\n") formatted = formatted.replace(/\n/g, "\r\n");
    if (trailingNewline) formatted += eol;

    if (formatted !== raw) {
      dirtyFiles.push(filename);
    }
    stagedWrites.push({ filePath, filename, formatted, changed: formatted !== raw });
  }

  if (isCheckOnly) {
    if (dirtyFiles.length > 0) {
      console.error(
        `Endless Tower | ${dirtyFiles.length} critical table(s) need formatting:\n  - ${dirtyFiles.join("\n  - ")}`
      );
      process.exit(1);
    }
    console.log(
      `Endless Tower | All ${files.length} critical tables (${totalEntries} entries) match Design System formatting.`
    );
    return;
  }

  for (const item of stagedWrites) {
    if (item.changed) {
      fs.writeFileSync(item.filePath, item.formatted, "utf8");
    }
  }

  console.log(
    `Endless Tower | Formatted ${stagedWrites.filter((i) => i.changed).length}/${files.length} critical tables (${totalEntries} entries verified cleanly).`
  );
}

main();
