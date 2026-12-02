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
  isNamedImports, isNamedExports, isStringLiteralLikeNode, SyntaxKind, visitEachChild, type Node,
} from "typescript/unstable/ast";
import config from "../tsconfig.json";

const root = resolve(import.meta.dir, "..");

const allowedEdges: readonly string[] = [];
const sourceExtensions = [".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs", ".svelte"];

interface ImportReference {
  specifier: string;
  typeOnly: boolean;
}

function allTypeSpecifiers(specifiers: readonly { readonly isTypeOnly: boolean }[]): boolean {
  return specifiers.length > 0 && specifiers.every(specifier => specifier.isTypeOnly);
}

function typescriptImports(source: Node): ImportReference[] {
  const imports: ImportReference[] = [];
  function visit(node: Node): Node {
    let specifier: Node | undefined;
    let typeOnly = false;
    if (isImportDeclaration(node)) {
      specifier = node.moduleSpecifier;
      const clause = node.importClause;
      const bindings = clause?.namedBindings;
      typeOnly = clause?.phaseModifier === SyntaxKind.TypeKeyword ||
        (!clause?.name && !!bindings && isNamedImports(bindings) && allTypeSpecifiers(bindings.elements));
    } else if (isExportDeclaration(node)) {
      specifier = node.moduleSpecifier;
      const clause = node.exportClause;
      typeOnly = node.isTypeOnly || (!!clause && isNamedExports(clause) && allTypeSpecifiers(clause.elements));
    } else if (isImportEqualsDeclaration(node) && isExternalModuleReference(node.moduleReference)) {
      specifier = node.moduleReference.expression;
      typeOnly = node.isTypeOnly;
    } else if (isImportTypeNode(node) && isLiteralTypeNode(node.argument)) {
      specifier = node.argument.literal;
      typeOnly = true;
    } else if (isCallExpression(node) && (
      isImportExpression(node.expression) || (isIdentifier(node.expression) && node.expression.text === "require")
    )) {
      specifier = node.arguments[0];
    }
    if (specifier && isStringLiteralLikeNode(specifier)) imports.push({ specifier: specifier.text, typeOnly });
    visitEachChild(node, visit);
    return node;
  }
  visit(source);
  return imports;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function svelteImports(source: string): ImportReference[] {
  const imports: ImportReference[] = [];
  // Svelte's ESTree includes both scripts and expressions in the template.
  function visit(node: unknown): void {
    if (Array.isArray(node)) {
      for (const child of node) visit(child);
      return;
    }
    if (!isRecord(node)) return;
    let specifier: unknown;
    let typeOnly = false;
    switch (node.type) {
      case "ImportDeclaration":
      case "ExportNamedDeclaration":
      case "ExportAllDeclaration": {
        specifier = node.source;
        const specifiers: unknown = node.specifiers;
        typeOnly = node.importKind === "type" || node.exportKind === "type" ||
          (Array.isArray(specifiers) && specifiers.length > 0 && specifiers.every(
            specifier => isRecord(specifier) && (specifier.importKind === "type" || specifier.exportKind === "type"),
          ));
        break;
      }
      case "ImportExpression":
        specifier = node.source;
        break;
      case "TSImportType":
        specifier = node.argument;
        typeOnly = true;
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
        imports.push({ specifier: specifier.value, typeOnly });
      }
      if (isRecord(specifier) && specifier.type === "TemplateLiteral" &&
          Array.isArray(specifier.quasis) && specifier.quasis.length === 1) {
        const segment: unknown = specifier.quasis[0];
        if (isRecord(segment) && isRecord(segment.value) && typeof segment.value.cooked === "string") {
          imports.push({ specifier: segment.value.cooked, typeOnly });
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

function inspectImports(
  file: string,
  imports: ImportReference[],
  runtimeGraph: ReadonlyMap<string, Set<string>>,
  violations: string[],
) {
  const [layer, module] = file.split("/");
  for (const { specifier, typeOnly } of imports) {
    const destination = dependencyPath(file, specifier);
    if (destination === undefined) continue;
    const [targetLayer, targetModule] = destination.split("/");
    const publicEntry = /^(?:index(?:\.(?:[cm]?[jt]sx?))?)?$/.test(destination);
    const location = `${file} imports ${JSON.stringify(specifier)}`;
    const fromCore = layer === "library" || file === "index.ts";
    if (fromCore && ["ui", "models", "tests"].includes(targetLayer!)) violations.push(location);
    if (layer === "library" && publicEntry) violations.push(`${location}; core must not import its own public entry.`);
    if (fromCore && module !== "development" && targetLayer === "library" && targetModule === "development") {
      violations.push(`${location}; runtime code must not import development tools.`);
    }
    if ((layer === "models" || layer === "ui") && specifier !== "city-library" &&
        (targetLayer === "library" || publicEntry)) {
      violations.push(`${location}; use "city-library".`);
    }
    if (layer === "library" && targetLayer === "library" && module !== "world-composition" &&
        module !== targetModule && module && targetModule) {
      const edge = `${module} -> ${targetModule}`;
      if (!allowedEdges.includes(edge)) violations.push(`Forbidden cross-module edge ${edge}: ${location}`);
    }
    if (!typeOnly && layer === "library" && targetLayer === "library") {
      const target = resolveSourcePath(destination, runtimeGraph);
      if (target) runtimeGraph.get(file)!.add(target);
    }
  }
}

function resolveSourcePath(destination: string, graph: ReadonlyMap<string, Set<string>>): string | undefined {
  if (graph.has(destination)) return destination;
  // Published JS specifiers can refer to their TypeScript source counterparts.
  const sourcePath = destination.replace(/\.([cm]?)js(x?)$/, ".$1ts$2");
  if (graph.has(sourcePath)) return sourcePath;
  for (const extension of sourceExtensions) {
    for (const candidate of [destination + extension, `${destination}/index${extension}`])
      if (graph.has(candidate)) return candidate;
  }
}

function inspectRuntimeCycles(graph: ReadonlyMap<string, Set<string>>, violations: string[]): void {
  const completed = new Set<string>();
  const active = new Set<string>();
  const path: string[] = [];
  function visit(file: string): void {
    if (completed.has(file)) return;
    if (active.has(file)) {
      violations.push(`File-level runtime import cycle: ${[...path.slice(path.indexOf(file)), file].join(" -> ")}`);
      return;
    }
    active.add(file);
    path.push(file);
    for (const target of graph.get(file)!) visit(target);
    path.pop();
    active.delete(file);
    completed.add(file);
  }
  for (const file of graph.keys()) visit(file);
}

test("imports respect the public entry and autonomous and acyclic library modules", async () => {
  const files = ["index.ts", ...new Bun.Glob("{library,models,ui}/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs,svelte}").scanSync(root)]
    .filter(file => !file.split("/").some(part => part === "node_modules" || part === "dist"))
    .sort();
  const scripts = files.filter(file => !file.endsWith(".svelte"));
  const components = files.filter(file => file.endsWith(".svelte"));
  const directory = await mkdtemp(join(tmpdir(), "city-library-imports-"));
  const configPath = join(directory, "tsconfig.json");
  const api = new API({ cwd: root });
  const runtimeGraph = new Map(
    files.filter(file => file.startsWith("library/")).map(file => [file, new Set<string>()]),
  );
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
        inspectImports(file, typescriptImports(source), runtimeGraph, violations);
      }
      for (const file of components) {
        inspectImports(file, svelteImports(await Bun.file(resolve(root, file)).text()), runtimeGraph, violations);
      }
    } finally {
      await snapshot.dispose();
    }
  } finally {
    await api.close();
    await rm(directory, { recursive: true, force: true });
  }

  inspectRuntimeCycles(runtimeGraph, violations);
  if (violations.length) throw new Error(`Import boundary violations:\n${violations.sort().join("\n")}`);
});
