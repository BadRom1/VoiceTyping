import { readdirSync, readFileSync } from "node:fs";
import { dirname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { globalViolations, importViolations, isScannedFile, isTestFile } from "./architecture-rules";

const SRC = dirname(fileURLToPath(import.meta.url));

interface CoreFile {
  /** Path relative to `src`, with forward slashes. */
  readonly path: string;
  readonly source: string;
}

function coreFiles(layer: string): CoreFile[] {
  const directory = resolve(SRC, layer);
  return readdirSync(directory, { recursive: true, encoding: "utf8" })
    .filter(isScannedFile)
    .map((name) => ({
      path: `${layer}/${name.split(sep).join("/")}`,
      source: readFileSync(resolve(directory, name), "utf8"),
    }));
}

describe("architecture rule detectors", () => {
  describe("imports", () => {
    it.each([
      ["a static import", `import { thing } from "../infrastructure/thing";`],
      ["a default import", `import thing from '../infrastructure/thing';`],
      ["a multi-line import", `import {\n  one,\n  two,\n} from "../infrastructure/thing";`],
      ["a type-only import", `import type { Thing } from "../infrastructure/thing";`],
      ["a named re-export", `export { thing } from "../infrastructure/thing";`],
      ["a star re-export", `export * from "../infrastructure/thing";`],
      ["a type re-export", `export type { Thing } from "../infrastructure/thing";`],
      ["a side-effect import", `import "../infrastructure/thing";`],
      ["a dynamic import", `const lazy = () => import("../infrastructure/thing");`],
      ["a dynamic import with a plain template literal", "const lazy = () => import(`../infrastructure/thing`);"],
    ])("flags %s of the infrastructure", (_label, source) => {
      expect(importViolations("domain/probe.ts", source, ["domain"])).toEqual([
        'domain/probe.ts imports infrastructure ("../infrastructure/thing")',
      ]);
    });

    it.each([
      ["require()", `const thing = require("../infrastructure/thing");`, /require\(\)/],
      ["import.meta.glob()", `const modules = import.meta.glob("../infrastructure/*.ts");`, /import\.meta\.glob/],
      ["new URL(…, import.meta.url)", `const url = new URL("../infrastructure/a.ts", import.meta.url);`, /new URL/],
      ["a dynamic import of a variable", "const lazy = () => import(modulePath);", /non-literal dynamic import/],
      ["a dynamic import of a call", "const lazy = () => import(pathOf(layer));", /non-literal dynamic import/],
      [
        "a dynamic import of an interpolated template",
        "const lazy = () => import(`../${layer}/thing`);",
        /non-literal dynamic import/,
      ],
      ["a triple-slash reference", `/// <reference lib="dom" />\nexport const one = 1;`, /triple-slash reference/],
      ["a triple-slash path reference", `  ///<reference path="../infrastructure/x.d.ts" />`, /triple-slash/],
    ])("flags %s", (_label, source, expected) => {
      const violations = importViolations("application/probe.ts", source, ["domain", "application"]);
      expect(violations).toHaveLength(1);
      expect(violations[0]).toMatch(expected);
    });

    it("flags a domain file importing the application", () => {
      expect(importViolations("domain/probe.ts", `import type { SpeechPort } from "../application/ports";`, ["domain"])).toEqual([
        'domain/probe.ts imports "../application/ports", outside its allowed layers',
      ]);
    });

    it("flags an application file importing outside the core", () => {
      const source = `import { boot } from "../main";\nimport { up } from "../../vite.config";`;
      expect(importViolations("application/probe.ts", source, ["domain", "application"])).toEqual([
        'application/probe.ts imports "../main", outside its allowed layers',
        'application/probe.ts imports "../../vite.config", outside its allowed layers',
      ]);
    });

    it("resolves relative paths from nested folders", () => {
      const allowed = ["domain", "application"];
      expect(importViolations("application/session/probe.ts", `import { a } from "../../domain/word";`, allowed)).toEqual([]);
      expect(importViolations("application/session/probe.ts", `import { a } from "../ports";`, allowed)).toEqual([]);
      expect(importViolations("application/session/probe.ts", `import { a } from "../../infrastructure/a";`, allowed)).toHaveLength(1);
      expect(importViolations("domain/sub/probe.ts", `import { a } from "../../application/ports";`, ["domain"])).toHaveLength(1);
    });

    it("flags packages, aliases and absolute paths", () => {
      const source = `import { readFileSync } from "node:fs";\nimport { a } from "@/infrastructure/a";\nimport { b } from "/src/main";`;
      expect(importViolations("domain/probe.ts", source, ["domain"])).toEqual([
        'domain/probe.ts imports the package "node:fs"',
        'domain/probe.ts imports the package "@/infrastructure/a"',
        'domain/probe.ts imports the package "/src/main"',
      ]);
    });

    it("allows vitest in test files only", () => {
      const source = `import { describe, it } from "vitest";`;
      expect(importViolations("domain/word.test.ts", source, ["domain"])).toEqual([]);
      expect(importViolations("domain/word.ts", source, ["domain"])).toEqual(['domain/word.ts imports the package "vitest"']);
    });

    it("reports every violation of a file", () => {
      const source = [
        `import { a } from "../infrastructure/a";`,
        `export { b } from "../infrastructure/b";`,
        `const c = require("../infrastructure/c");`,
      ].join("\n");
      expect(importViolations("domain/probe.ts", source, ["domain"])).toHaveLength(3);
    });

    it.each([
      ["imports within the allowed layers", `import { Word } from "../domain";\nimport type { SpeechPort } from "./ports";`],
      ["an import in a line comment", `// import { thing } from "../infrastructure/thing";\nexport const one = 1;`],
      ["an import in a block comment", `/*\n * import { thing } from "../infrastructure/thing";\n */\nexport const one = 1;`],
      ["a reference directive inside a block comment", `/*\n/// <reference lib="dom" />\n*/\nexport const one = 1;`],
      ["a property named require", `const value = options.require("x");`],
      ["a method named import", `registry.import("../infrastructure/thing");`],
      ["an identifier ending in import", `const reimport = 1;\nexport const from = "../infrastructure/thing";`],
    ])("accepts %s", (_label, source) => {
      expect(importViolations("application/probe.ts", source, ["domain", "application"])).toEqual([]);
    });
  });

  describe("forbidden globals", () => {
    it.each([
      ["Date", "const now = Date.now();"],
      ["Date", "const day = new Date();"],
      ["Date", "function stamp(at: Date): void {}"],
      ["Math.random", "const pick = Math.random();"],
      ["Math.random", "const pick = Math . random();"],
      ["performance", "const now = performance.now();"],
      ["globalThis", "const now = globalThis.performance.now();"],
      ["window", "const id = window.setTimeout(run, 10);"],
      ["setTimeout", "setTimeout(run, 10);"],
      ["setInterval", "const id = setInterval(run, 10);"],
      ["requestAnimationFrame", "requestAnimationFrame(run);"],
      ["document", `const app = document.querySelector("#app");`],
      ["navigator", "const language = navigator.language;"],
      ["HTMLElement", "let node: HTMLElement | undefined;"],
      ["speechSynthesis", "speechSynthesis.cancel();"],
      ["SpeechSynthesisUtterance", `const said = new SpeechSynthesisUtterance("mot");`],
      ["AudioContext", "const audio = new AudioContext();"],
      ["Audio", `const clip = new Audio("/clips/mot.opus");`],
      ["localStorage", `localStorage.setItem("best", "42");`],
      ["sessionStorage", "sessionStorage.clear();"],
      ["indexedDB", `indexedDB.open("db");`],
      ["fetch", `const response = await fetch("/words.json");`],
      ["alert", `alert("done");`],
      ["location", "const here = location.href;"],
      ["crypto", "const id = crypto.randomUUID();"],
      ["WebSocket", `const socket = new WebSocket("ws://localhost");`],
      ["Worker", `const worker = new Worker("./worker.js");`],
      ["self", "self.postMessage(1);"],
      ["queueMicrotask", "queueMicrotask(run);"],
      ["Date", "const label = `at ${Date.now()} ms`;"],
    ])("flags %s in « %s »", (name, source) => {
      expect(globalViolations(source)).toEqual([name]);
    });

    it("reports each forbidden global once", () => {
      expect(globalViolations("const a = Date.now() + Date.now() + Math.random();")).toEqual(["Date", "Math.random"]);
    });

    it.each([
      ["a line comment", "// reads document and window, then calls fetch\nexport const one = 1;"],
      ["a block comment", "/** Uses Date.now() and localStorage. */\nexport const one = 1;"],
      ["a double-quoted string", `const message = "the document was saved by fetch at Date";`],
      ["a single-quoted string", "const message = 'window and navigator';"],
      ["the text of a template literal", "const message = `window ${count} closed, see location`;"],
      ["a string containing an escaped quote", `const message = "say \\"Date\\" twice";`],
      ["a string containing a comment marker", `const url = "http://localhost"; const size = 1;`],
      ["property accesses", "const total = result.performance + stats.document + view.location + this.self;"],
      ["optional property accesses", "const total = result?.performance ?? stats?.document;"],
      ["a property access split over lines", "const value = stats\n  .document;"],
      ["a method named like a global", "queue.fetch(); list.alert(); pool.Worker();"],
      ["identifiers that merely contain a forbidden name", "const windowSize = 5; const updatedDate = 1; const $window = 2; const fetcher = 3;"],
      ["Math without random", "const top = Math.max(1, 2) + Math.randomish;"],
    ])("accepts %s", (_label, source) => {
      expect(globalViolations(source)).toEqual([]);
    });
  });

  describe("file selection", () => {
    it.each(["a.ts", "a.tsx", "a.mts", "a.cts", "a.js", "a.mjs", "deep/a.test.ts"])("scans %s", (path) => {
      expect(isScannedFile(path)).toBe(true);
    });

    it.each(["a.json", "a.md", "a.css", "ats", "a.ts.snap"])("skips %s", (path) => {
      expect(isScannedFile(path)).toBe(false);
    });

    it("recognizes test files", () => {
      expect(isTestFile("domain/word.test.ts")).toBe(true);
      expect(isTestFile("domain/word.test.tsx")).toBe(true);
      expect(isTestFile("domain/word.test.mjs")).toBe(true);
      expect(isTestFile("domain/word.ts")).toBe(false);
      expect(isTestFile("application/test-fakes.ts")).toBe(false);
    });
  });
});

describe("hexagonal architecture", () => {
  const domainFiles = coreFiles("domain");
  const applicationFiles = coreFiles("application");

  it("finds the core source files", () => {
    expect(domainFiles.map((file) => file.path)).toContain("domain/typing-session.ts");
    expect(applicationFiles.map((file) => file.path)).toContain("application/ports.ts");
  });

  it("keeps the domain free of imports from outside the domain", () => {
    expect(domainFiles.flatMap((file) => importViolations(file.path, file.source, ["domain"]))).toEqual([]);
  });

  it("lets the application import only the domain and itself", () => {
    const allowed = ["domain", "application"];
    expect(applicationFiles.flatMap((file) => importViolations(file.path, file.source, allowed))).toEqual([]);
  });

  it("keeps browser, clock and randomness globals out of the core", () => {
    const violations = [...domainFiles, ...applicationFiles]
      .filter((file) => !isTestFile(file.path))
      .flatMap((file) => globalViolations(file.source).map((name) => `${file.path} uses ${name}`));
    expect(violations).toEqual([]);
  });
});
