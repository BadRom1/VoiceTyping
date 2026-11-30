/**
 * Regex-based detectors behind the architecture test. They are deliberately approximate (no
 * TypeScript parser): a regex literal containing quotes or comment markers would confuse them.
 */

const SCANNED_FILE = /\.(?:tsx?|mts|cts|js|mjs)$/;
const TEST_FILE = /\.test\.(?:tsx?|mts|cts|js|mjs)$/;

export const FORBIDDEN_GLOBALS: readonly string[] = [
  "window",
  "document",
  "navigator",
  "HTMLElement",
  "speechSynthesis",
  "SpeechSynthesisUtterance",
  "AudioContext",
  "localStorage",
  "fetch",
  "performance",
  "setTimeout",
  "setInterval",
  "requestAnimationFrame",
  "Date",
  "Math.random",
  "Audio",
  "alert",
  "location",
  "crypto",
  "WebSocket",
  "Worker",
  "sessionStorage",
  "indexedDB",
  "self",
  "queueMicrotask",
  "globalThis",
];

export function isScannedFile(path: string): boolean {
  return SCANNED_FILE.test(path);
}

export function isTestFile(path: string): boolean {
  return TEST_FILE.test(path);
}

interface ScannedSource {
  /** Source without comments, string literals kept. */
  readonly code: string;
  /** Source without comments, string contents removed (template interpolations kept). */
  readonly codeWithoutStrings: string;
  readonly hasReferenceDirective: boolean;
}

// Strings come first so that comment markers inside a literal are not mistaken for comments.
const STRING_OR_COMMENT =
  /("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|(`(?:\\.|[^`\\])*`)|(\/\*[\s\S]*?\*\/)|(\/\/[^\n]*)/g;

function scan(source: string): ScannedSource {
  let hasReferenceDirective = false;
  let codeWithoutStrings = "";
  let cursor = 0;
  const code = source.replace(
    STRING_OR_COMMENT,
    (match: string, quoted: string | undefined, template: string | undefined, _block, line: string | undefined, offset: number) => {
      codeWithoutStrings += source.slice(cursor, offset);
      cursor = offset + match.length;
      if (quoted !== undefined) {
        codeWithoutStrings += '""';
        return match;
      }
      if (template !== undefined) {
        const interpolations = Array.from(template.matchAll(/\$\{([^}]*)\}/g), (found) => found[1] ?? "");
        codeWithoutStrings += ['""', ...interpolations].join(" + ");
        return match;
      }
      if (line !== undefined && /^\/\/\/\s*<reference\b/.test(line)) {
        hasReferenceDirective = true;
      }
      return "";
    },
  );
  codeWithoutStrings += source.slice(cursor);
  return { code, codeWithoutStrings, hasReferenceDirective };
}

const NOT_A_MEMBER = "(?<![\\w$])(?<!\\.\\s*)";

const STATIC_IMPORT = new RegExp(`${NOT_A_MEMBER}(?:import|export)\\b[^;'"\`()]*?\\bfrom\\s*(["'])([^"'\\n]+)\\1`, "g");
const SIDE_EFFECT_IMPORT = new RegExp(`${NOT_A_MEMBER}import\\s*(["'])([^"'\\n]+)\\1`, "g");
const DYNAMIC_IMPORT = new RegExp(`${NOT_A_MEMBER}import\\s*\\(\\s*([^)]*)`, "g");
const LITERAL_ARGUMENT = /^(["'`])([^"'`$\n]+)\1\s*(?:,[\s\S]*)?$/;
const REQUIRE_CALL = new RegExp(`${NOT_A_MEMBER}require\\s*\\(`);
const IMPORT_META_GLOB = /\bimport\s*\.\s*meta\s*\.\s*glob\b/;
const URL_FROM_IMPORT_META = /\bnew\s+URL\s*\([^)]*\bimport\s*\.\s*meta\s*\.\s*url\b/;

/** Resolves a relative specifier against a file path; both use forward slashes, relative to `src`. */
function resolveRelative(fromFile: string, specifier: string): string | undefined {
  const segments = fromFile.split("/").slice(0, -1);
  for (const part of specifier.split("/")) {
    if (part === "" || part === ".") {
      continue;
    }
    if (part !== "..") {
      segments.push(part);
    } else if (segments.pop() === undefined) {
      return undefined;
    }
  }
  return segments.join("/");
}

/**
 * Violations of the layering rules in one core file. `path` is relative to `src` with forward
 * slashes; `allowedLayers` are the top-level folders of `src` the file may import from.
 */
export function importViolations(path: string, source: string, allowedLayers: readonly string[]): string[] {
  const { code, hasReferenceDirective } = scan(source);
  const violations: string[] = [];
  const specifiers: string[] = [];

  for (const pattern of [STATIC_IMPORT, SIDE_EFFECT_IMPORT]) {
    specifiers.push(...Array.from(code.matchAll(pattern), (match) => match[2] ?? ""));
  }
  for (const match of code.matchAll(DYNAMIC_IMPORT)) {
    const literal = LITERAL_ARGUMENT.exec((match[1] ?? "").trim());
    if (literal?.[2] === undefined) {
      violations.push(`${path} uses a non-literal dynamic import`);
    } else {
      specifiers.push(literal[2]);
    }
  }

  for (const specifier of specifiers) {
    if (!specifier.startsWith(".")) {
      const allowed = isTestFile(path) && (specifier === "vitest" || specifier.startsWith("vitest/"));
      if (!allowed) {
        violations.push(`${path} imports the package "${specifier}"`);
      }
      continue;
    }
    const layer = resolveRelative(path, specifier)?.split("/")[0];
    if (layer === "infrastructure") {
      violations.push(`${path} imports infrastructure ("${specifier}")`);
    } else if (layer === undefined || !allowedLayers.includes(layer)) {
      violations.push(`${path} imports "${specifier}", outside its allowed layers`);
    }
  }

  if (REQUIRE_CALL.test(code)) {
    violations.push(`${path} uses require()`);
  }
  if (IMPORT_META_GLOB.test(code)) {
    violations.push(`${path} uses import.meta.glob()`);
  }
  if (URL_FROM_IMPORT_META.test(code)) {
    violations.push(`${path} uses new URL(…, import.meta.url)`);
  }
  if (hasReferenceDirective) {
    violations.push(`${path} uses a triple-slash reference directive`);
  }
  return violations;
}

/**
 * Names of the forbidden globals used in a source, ignoring comments, string contents and property
 * accesses such as `stats.document`.
 */
export function globalViolations(source: string): string[] {
  const { codeWithoutStrings } = scan(source);
  return FORBIDDEN_GLOBALS.filter((name) => {
    const pattern = name.split(".").join("\\s*\\.\\s*");
    return new RegExp(`${NOT_A_MEMBER}${pattern}(?![\\w$])`).test(codeWithoutStrings);
  });
}
