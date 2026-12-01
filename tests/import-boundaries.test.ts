import { test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "svelte/compiler";
import { API } from "typescript/unstable/async";
import {
  isCallExpression, isExportDeclaration, isExternalModuleReference, isIdentifier, isImportDeclaration,
  isImportEqualsDeclaration, isImportExpression, isImportTypeNode, isLiteralTypeNode,
  isStringLiteralLikeNode, visitEachChild, type Node,
} from "typescript/unstable/ast";
import config from "../tsconfig.json";

const root = resolve(import.meta.dir, "..");

// Ratchet the current top-level library dependencies while modules are decoupled.
const allowedEdges = [
  "agenda -> agent",
  "agent -> geometry",
  "agent -> world",
  "continuous -> agent",
  "execution -> agent",
  "geometry -> agent",
  "geometry -> grid",
  "graph -> agent",
  "graph -> geometry",
  "graph -> random",
  "grid -> agent",
  "grid -> geometry",
  "grid -> random",
  "grid -> world",
  "measurement -> agent",
  "random -> agent",
  "stats -> agent",
  "storage -> agent",
  "storage -> measurement",
  "studies -> agent",
  "studies -> stats",
  "studies -> world",
  "world -> agenda",
  "world -> agent",
  "world -> geometry",
  "world -> graph",
  "world -> grid",
  "world -> random",
] as const;

function typescriptImports(source: Node): string[] {
  const imports: string[] = [];
  function visit(node: Node): Node {
    let specifier: Node | undefined;
    if (isImportDeclaration(node) || isExportDeclaration(node)) {
      specifier = node.moduleSpecifier;
    } else if (isImportEqualsDeclaration(node) && isExternalModuleReference(node.moduleReference)) {
      specifier = node.moduleReference.expression;
    } else if (isImportTypeNode(node) && isLiteralTypeNode(node.argument)) {
      specifier = node.argument.literal;
    } else if (isCallExpression(node) && (
      isImportExpression(node.expression) || (isIdentifier(node.expression) && node.expression.text === "require")
    )) {
      specifier = node.arguments[0];
    }
    if (specifier && isStringLiteralLikeNode(specifier)) imports.push(specifier.text);
    visitEachChild(node, visit);
    return node;
  }
  visit(source);
  return imports;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function svelteImports(source: string): string[] {
  const imports: string[] = [];
  // Svelte's ESTree includes both scripts and expressions in the template.
  function visit(node: unknown): void {
    if (Array.isArray(node)) {
      for (const child of node) visit(child);
      return;
    }
    if (!isRecord(node)) return;
    let specifier: unknown;
    switch (node.type) {
      case "ImportDeclaration":
      case "ExportNamedDeclaration":
      case "ExportAllDeclaration":
      case "ImportExpression":
        specifier = node.source;
        break;
      case "TSImportType":
        specifier = node.argument;
        break;
      case "TSExternalModuleReference":
        specifier = node.expression;
        break;
      case "CallExpression":
        if (isRecord(node.callee) && node.callee.type === "Identifier" && node.callee.name === "require" &&
            Array.isArray(node.arguments)) specifier = node.arguments[0];
        break;
    }
    if (isRecord(specifier)) {
      if (specifier.type === "TSLiteralType") specifier = specifier.literal;
      if (isRecord(specifier) && specifier.type === "Literal" && typeof specifier.value === "string") {
        imports.push(specifier.value);
      }
      if (isRecord(specifier) && specifier.type === "TemplateLiteral" &&
          Array.isArray(specifier.quasis) && specifier.quasis.length === 1) {
        const segment: unknown = specifier.quasis[0];
        if (isRecord(segment) && isRecord(segment.value) && typeof segment.value.cooked === "string") {
          imports.push(segment.value.cooked);
        }
      }
    }
    for (const child of Object.values(node)) visit(child);
  }
  visit(parse(source, { modern: true }));
  return imports;
}

function dependencyPath(file: string, specifier: string): string | undefined {
  if (specifier.startsWith("file:")) return relative(root, fileURLToPath(specifier));
  const path = specifier.split(/[?#]/, 1)[0]!;
  if (path.startsWith(".")) return relative(root, resolve(root, dirname(file), path));
  if (isAbsolute(path)) return relative(root, path);
  if (path.startsWith("city-library/")) return path.slice("city-library/".length);
  for (const [pattern, [target]] of Object.entries(config.compilerOptions.paths)) {
    if (!target) continue;
    if (pattern === specifier) return relative(root, resolve(root, target));
    if (pattern.endsWith("/*") && specifier.startsWith(pattern.slice(0, -1))) {
      return relative(root, resolve(root, target.replace("*", specifier.slice(pattern.length - 1))));
    }
  }
}

function inspectImports(file: string, imports: string[], edges: Map<string, string>, violations: string[]) {
  const [layer, module] = file.split("/");
  for (const specifier of imports) {
    const destination = dependencyPath(file, specifier);
    if (destination === undefined) continue;
    const [targetLayer, targetModule] = destination.split("/");
    const publicEntry = /^(?:index(?:\.(?:[cm]?[jt]sx?))?)?$/.test(destination);
    const location = `${file} imports ${JSON.stringify(specifier)}`;
    const fromCore = layer === "library" || file === "index.ts";
    if (fromCore && ["ui", "models", "tests"].includes(targetLayer!)) violations.push(location);
    if (layer === "library" && publicEntry) violations.push(`${location}; core must not import its own public entry.`);
    if ((layer === "models" || layer === "ui") && specifier !== "city-library" &&
        (targetLayer === "library" || publicEntry)) {
      violations.push(`${location}; use "city-library".`);
    }
    if (layer === "library" && targetLayer === "library" && module !== targetModule && module && targetModule) {
      const edge = `${module} -> ${targetModule}`;
      if (!edges.has(edge)) edges.set(edge, location);
    }
  }
}

test("imports respect the public entry and the library dependency ratchet", async () => {
  const files = ["index.ts", ...new Bun.Glob("{library,models,ui}/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs,svelte}").scanSync(root)]
    .filter(file => !file.split("/").some(part => part === "node_modules" || part === "dist"))
    .sort();
  const scripts = files.filter(file => !file.endsWith(".svelte"));
  const components = files.filter(file => file.endsWith(".svelte"));
  const directory = await mkdtemp(join(tmpdir(), "city-library-imports-"));
  const configPath = join(directory, "tsconfig.json");
  const api = new API({ cwd: root });
  const edges = new Map<string, string>();
  const violations: string[] = [];
  try {
    await writeFile(configPath, JSON.stringify({
      compilerOptions: { allowJs: true, noResolve: true, noLib: true, types: [] },
      files: scripts.map(file => resolve(root, file)),
    }));
    const snapshot = await api.updateSnapshot({ openProjects: [configPath] });
    try {
      const project = snapshot.getProject(configPath);
      if (!project) throw new Error("Could not load the import-boundary project.");
      for (const file of scripts) {
        const source = await project.program.getSourceFile(resolve(root, file));
        if (!source) throw new Error(`Could not parse ${file}.`);
        inspectImports(file, typescriptImports(source), edges, violations);
      }
      for (const file of components) {
        inspectImports(file, svelteImports(await Bun.file(resolve(root, file)).text()), edges, violations);
      }
    } finally {
      await snapshot.dispose();
    }
  } finally {
    await api.close();
    await rm(directory, { recursive: true, force: true });
  }

  const allowed: ReadonlySet<string> = new Set(allowedEdges);
  for (const [edge, location] of edges) {
    if (!allowed.has(edge)) violations.push(`New cross-module edge ${edge}: ${location}`);
  }
  for (const edge of allowed) {
    if (!edges.has(edge)) violations.push(`Removed cross-module edge ${edge}; tighten the allowlist.`);
  }
  if (violations.length) throw new Error(`Import boundary violations:\n${violations.sort().join("\n")}`);
});
