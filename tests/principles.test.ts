import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import {
  AGENTIC_DESIGN_TOKENS,
  COMPONENT_CONTRACTS,
  auditAgenticTokens,
} from "../src/features/design-system/agentic-tokens";

function collectFilesRecursive(dir: string, ext: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFilesRecursive(fullPath, ext));
    } else if (entry.isFile() && entry.name.endsWith(ext)) {
      results.push(fullPath);
    }
  }
  return results;
}

describe("Endless Tower Constitution Principles", () => {
  /**
   * @principle:P-003
   * Decoupling between pure rule logic and Foundry runtime globals (`game`, `canvas`, `Hooks`, `ui`, `ChatMessage`),
   * enforcing Vertical Slices (`config.ts`, `rules.ts`, `adapter.ts`, `index.ts`) across all features.
   */
  it("@principle:P-003 enforces Vertical Slices and pure decoupled rules across all features", () => {
    const rootDir = path.resolve(__dirname, "..");
    const featuresDir = path.join(rootDir, "src/features");
    const entries = fs.readdirSync(featuresDir, { withFileTypes: true });

    // No loose .ts feature files directly under src/features/
    const looseFeatureFiles = entries
      .filter((e) => e.isFile() && e.name.endsWith(".ts"))
      .map((e) => e.name);
    expect(looseFeatureFiles).toEqual([]);

    const featureDirs = entries.filter((e) => e.isDirectory()).map((e) => e.name);
    expect(featureDirs.length).toBeGreaterThanOrEqual(15);

    for (const dirName of featureDirs) {
      const featurePath = path.join(featuresDir, dirName);
      for (const requiredFile of ["config.ts", "rules.ts", "adapter.ts", "index.ts"]) {
        expect(
          fs.existsSync(path.join(featurePath, requiredFile)),
          `Missing ${requiredFile} in src/features/${dirName}`
        ).toBe(true);
      }

      const configContent = fs.readFileSync(path.join(featurePath, "config.ts"), "utf-8");
      expect(configContent, `Missing UI_TEXT export in src/features/${dirName}/config.ts`).toMatch(
        /export\s+const\s+UI_TEXT\b/
      );

      const rulesContent = fs.readFileSync(path.join(featurePath, "rules.ts"), "utf-8");
      expect(
        rulesContent,
        `Foundry global reference found in src/features/${dirName}/rules.ts`
      ).not.toMatch(/\b(game|canvas|Hooks|ui|ChatMessage)\b/);
    }
  });

  /**
   * @principle:P-004
   * Three-tier visual reversibility (Settings, API toggle, and cleanup).
   */
  it("@principle:P-004 visual particle controller provides stop and cleanup listeners", () => {
    const particleModulePath = path.resolve(__dirname, "../src/features/landing-scene/rules.ts");
    const content = fs.readFileSync(particleModulePath, "utf-8");

    expect(content).toContain("cancelAnimationFrame");
    expect(content).toContain("removeEventListener");
  });

  /**
   * @principle:P-005
   * Cinematic Edge-to-Edge Ribbon layout for announcements.
   */
  it("@principle:P-005 cinematic announcements use edge-to-edge ribbon layout", () => {
    const cssPath = path.resolve(__dirname, "../styles/critical-encounter.css");
    const css = fs.readFileSync(cssPath, "utf-8");

    expect(css).toMatch(/width:\s*100vw/);
    expect(css).toMatch(/border-left:\s*none/);
    expect(css).toMatch(/border-right:\s*none/);
    expect(css).toMatch(/backdrop-filter:\s*blur/);
  });

  /**
   * @principle:P-006
   * Standardized Celestial Chronicle HTML structure, zero inline styles, preserved media, and balanced DCs.
   */
  it("@principle:P-006 critical tables follow standardized Design System HTML format and balanced DCs", () => {
    const tablesDir = path.resolve(__dirname, "../data/tables/critical");
    const tableFiles = fs.readdirSync(tablesDir).filter((f) => f.endsWith(".json"));

    expect(tableFiles.length).toBe(8);

    for (const file of tableFiles) {
      const filePath = path.join(tablesDir, file);
      const data = JSON.parse(fs.readFileSync(filePath, "utf-8"));
      const variant = file.includes("sucesso-") ? "is-hit" : "is-fumble";
      const expectedBadgePrefix = file.includes("sucesso-")
        ? "✦ ACERTO CRÍTICO · "
        : "✧ FALHA CRÍTICA · ";

      expect(data.description ?? "").toBe("");
      expect(data.results.length).toBe(20);

      for (const entry of data.results) {
        expect(entry.name.trim().length).toBeGreaterThan(0);
        expect(entry.description).toContain(`<div class="et-critical-table-card ${variant}">`);
        expect(entry.description).toContain(
          `<div class="et-card-badge-row"><span class="et-card-badge">${expectedBadgePrefix}`
        );
        expect(entry.description).not.toMatch(/<h3\b/i);
        expect(entry.description).toContain('<div class="et-card-mechanic">');
        expect(entry.description).not.toMatch(/\bstyle\s*=\s*["']/i);
        expect(entry.description).not.toMatch(/#[0-9a-fA-F]{3,8}(?![a-zA-Z0-9_-])/);

        if (!file.includes("sucesso-magico")) {
          expect(entry.description).toMatch(/<div class="et-card-media"><img\s+src="/);
        }

        const dcMatches = [...entry.description.matchAll(/dc=(\d+)/gi)];
        for (const match of dcMatches) {
          const dc = parseInt(match[1], 10);
          expect([10, 15]).toContain(dc);
        }
      }
    }
  });

  /**
   * @principle:P-011
   * Agentic Design System governance: W3C DTCG <-> CSS sync, WCAG 2.1, anti-halation, 60-30-10, and anti-box-in-box.
   */
  it("@principle:P-011 Agentic Design System enforces DTCG sync, WCAG 2.1 contrast, 60-30-10 rule, and anti-nesting contracts", () => {
    const rootDir = path.resolve(__dirname, "..");
    const agenticTokensPath = path.join(rootDir, "src/features/design-system/agentic-tokens.ts");
    const agenticContent = fs.readFileSync(agenticTokensPath, "utf-8");

    expect(agenticContent).not.toMatch(/\b(game|canvas|Hooks|ui|ChatMessage)\b/);

    const report = auditAgenticTokens();
    expect(report.violations).toEqual([]);
    expect(report.passed).toBe(true);
    expect(report.checkedContrastCount).toBeGreaterThanOrEqual(10);
    expect(report.checkedAlphaCount).toBeGreaterThanOrEqual(3);

    const fileCache = new Map<string, string>();
    for (const [key, token] of Object.entries(AGENTIC_DESIGN_TOKENS)) {
      if (!fileCache.has(token.sourceFile)) {
        fileCache.set(token.sourceFile, fs.readFileSync(path.join(rootDir, token.sourceFile), "utf-8"));
      }
      const cssText = fileCache.get(token.sourceFile)!;
      const escapedVar = token.cssVar.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const escapedVal = token.$value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
      const syncRegex = new RegExp(`${escapedVar}:\\s*${escapedVal}\\s*;`, "i");
      expect(cssText, `Token ${key} (${token.cssVar}) out of sync in ${token.sourceFile}`).toMatch(syncRegex);
    }

    const chatCardContract = COMPONENT_CONTRACTS["chat-feature-card"];
    expect(chatCardContract).toBeDefined();
    expect(chatCardContract.maxNestedContainers).toBe(1);
    expect(chatCardContract.selectors).toEqual(
      expect.arrayContaining([
        ".et-abracado-chat-card",
        ".et-critical-chat-announcement",
        ".et-critical-roll-card",
        ".et-maneuver-card",
        ".et-temporal-chat-card",
        ".et-critical-table-card",
        ".et-knowledge-revolt-card",
      ])
    );

    const combinedChatFeatureCss = [
      fs.readFileSync(path.join(rootDir, "styles/abracado-destino.css"), "utf-8"),
      fs.readFileSync(path.join(rootDir, "styles/critical-encounter.css"), "utf-8"),
      fs.readFileSync(path.join(rootDir, "styles/design-system/chat.css"), "utf-8"),
    ].join("\n");

    for (const selector of chatCardContract.selectors) {
      const escapedSel = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const blockMatch = combinedChatFeatureCss.match(new RegExp(`${escapedSel}[^{]*\\{([^}]*)\\}`));
      expect(blockMatch, `Missing CSS rule block for ${selector}`).not.toBeNull();
      const ruleBody = blockMatch![1];
      for (const rule of chatCardContract.requiredRules) {
        expect(ruleBody, `${selector} missing required rule "${rule}"`).toContain(rule);
      }
    }

    // Zero hardcoded hex colors in CSS outside canonical tokens.css and the variable block of sheets.css
    const cssFiles = collectFilesRecursive(path.join(rootDir, "styles"), ".css");
    for (const cssFile of cssFiles) {
      const relPath = path.relative(rootDir, cssFile).replace(/\\/g, "/");
      if (relPath === "styles/design-system/tokens.css") continue;

      let content = fs.readFileSync(cssFile, "utf-8");
      if (relPath === "styles/design-system/sheets.css") {
        const marker = "color: var(--color-text-primary);";
        const idx = content.indexOf(marker);
        if (idx !== -1) {
          const blockClose = content.indexOf("}", idx);
          if (blockClose !== -1) content = content.slice(blockClose + 1);
        }
      }

      const withoutComments = content.replace(/\/\*[\s\S]*?\*\//g, "");
      const hexMatches = withoutComments.match(/#[0-9a-fA-F]{3,8}(?![a-zA-Z0-9_-])/g);
      expect(hexMatches, `Hardcoded hex colors found in ${relPath}`).toBeNull();
    }

    // Zero inline style="..." HTML attributes inside feature modules
    const featureTsFiles = collectFilesRecursive(path.join(rootDir, "src/features"), ".ts");
    for (const tsFile of featureTsFiles) {
      const relPath = path.relative(rootDir, tsFile).replace(/\\/g, "/");
      const tsContent = fs.readFileSync(tsFile, "utf-8");
      expect(tsContent, `Inline style="..." attribute found in ${relPath}`).not.toMatch(
        /\bstyle\s*=\s*["']/
      );
    }
  });

  /**
   * @principle:P-013
   * Unified interactive d20 roll dispatching through Midi-QoL's active roll system.
   */
  it("@principle:P-013 restricts direct EpicRolls5e and MonksTokenBar calls to src/features/roll-dispatcher", () => {
    const rootDir = path.resolve(__dirname, "..");
    const featureTsFiles = collectFilesRecursive(path.join(rootDir, "src/features"), ".ts");

    for (const tsFile of featureTsFiles) {
      const relPath = path.relative(rootDir, tsFile).replace(/\\/g, "/");
      if (relPath.startsWith("src/features/roll-dispatcher/")) continue;

      const content = fs.readFileSync(tsFile, "utf-8");
      expect(
        content,
        `Direct roll UI module reference found outside roll-dispatcher in ${relPath}`
      ).not.toMatch(/\b(EpicRolls5e|MonksTokenBar)\b/);
    }

    const dispatcherAdapter = fs.readFileSync(
      path.join(rootDir, "src/features/roll-dispatcher/adapter.ts"),
      "utf-8"
    );
    expect(dispatcherAdapter).toContain("resolveConfiguredRollEngine");
    expect(dispatcherAdapter).toContain("MIDI_QOL_MODULE_ID");
    expect(dispatcherAdapter).toContain("MIDI_QOL_CONFIG_SETTING");

    const maneuversAdapter = fs.readFileSync(
      path.join(rootDir, "src/features/combat-maneuvers/adapter.ts"),
      "utf-8"
    );
    expect(maneuversAdapter).toContain("requestContestedSkillRoll");
  });

  /**
   * @principle:P-014
   * Canon alignment governance and strict anti-spoiler barrier preventing gm_truth leaks in Foundry UI surfaces.
   */
  it("@principle:P-014 enforces canon alignment rule and blocks gm_truth spoiler leaks in player-facing content", () => {
    const rootDir = path.resolve(__dirname, "..");
    const canonRulePath = path.join(rootDir, ".agents/rules/canon-alignment.md");
    expect(fs.existsSync(canonRulePath)).toBe(true);

    const canonRuleContent = fs.readFileSync(canonRulePath, "utf-8");
    expect(canonRuleContent).toContain("gm_truth");
    expect(canonRuleContent).toContain("Lore Gap Brief");
    expect(canonRuleContent).toContain("vendor/canon");

    const gmTruthPatterns = [
      /\b(Kuramoto|Vietoris-Rips|Ictus|Ant[íi]fase|Hodge|Krypt[óo]lise|Grau Zero|Verdade do GM)\b/i,
      /λ₂|λ2/,
    ];

    const featureConfigFiles = collectFilesRecursive(path.join(rootDir, "src/features"), ".ts").filter(
      (filePath) => path.basename(filePath) === "config.ts"
    );
    const criticalTableFiles = collectFilesRecursive(
      path.join(rootDir, "data/tables/critical"),
      ".json"
    );
    const quotesPath = path.join(rootDir, "data/quotes.json");

    const uiFilesToScan = [
      ...featureConfigFiles,
      ...criticalTableFiles,
      ...(fs.existsSync(quotesPath) ? [quotesPath] : []),
    ];

    expect(uiFilesToScan.length).toBeGreaterThanOrEqual(9);

    for (const filePath of uiFilesToScan) {
      const relPath = path.relative(rootDir, filePath).replace(/\\/g, "/");
      const content = fs.readFileSync(filePath, "utf-8");
      for (const pattern of gmTruthPatterns) {
        expect(content, `gm_truth spoiler leak (${pattern}) found in ${relPath}`).not.toMatch(
          pattern
        );
      }
    }
  });
});
