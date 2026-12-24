import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

import { tokens } from "./tokens";

type FigmaNode = {
  type?: string;
  value?: unknown;
  extensions?: { "org.lukasoppermann.figmaDesignTokens"?: { exportKey?: string } };
  [key: string]: unknown;
};

function isTokenNode(value: unknown): value is FigmaNode {
  return !!value && typeof value === "object" && "type" in (value as Record<string, unknown>);
}

function walk(node: unknown, prefix: string[], out: { path: string[]; node: FigmaNode }[]) {
  if (!isTokenNode(node)) return;
  const ext = node.extensions?.["org.lukasoppermann.figmaDesignTokens"];
  if (ext?.exportKey === "variables") {
    out.push({ path: prefix, node });
    return;
  }
  if (typeof node.value !== "undefined" && typeof node.type === "string" && ext) {
    out.push({ path: prefix, node });
    return;
  }
  for (const [key, value] of Object.entries(node)) {
    if (key === "extensions") continue;
    if (value && typeof value === "object") walk(value, [...prefix, key], out);
  }
}

function normalizeHex(value: string): string {
  const raw = value.replace("#", "").toLowerCase();
  if (raw.length === 8 && raw.endsWith("ff")) return `#${raw.slice(0, 6)}`;
  if (raw.length === 6) return `#${raw}`;
  return `#${raw}`;
}

function figmaColorKey(parts: string[]): string {
  const [root, mode, ...rest] = parts;
  if (root !== "color") throw new Error(`unexpected ${parts.join(".")}`);
  const name = rest
    .map((p) => p.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase()))
    .join("");
  return `${mode}.${name}`;
}

function getByPath(obj: unknown, parts: string[]): unknown {
  let cur: unknown = obj;
  for (const p of parts) {
    if (!cur || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[p];
  }
  return cur;
}

function readFigmaExport(): Record<string, unknown> {
  const docsDir = path.resolve(process.cwd(), "..", "docs");
  const candidates = ["design-tokens.json", "design-tokens.tokens.json"];
  for (const name of candidates) {
    const full = path.join(docsDir, name);
    if (fs.existsSync(full)) return JSON.parse(fs.readFileSync(full, "utf8")) as Record<string, unknown>;
  }
  throw new Error(`Figma token export not found in docs/ (tried: ${candidates.join(", ")})`);
}

describe("figma match", () => {
  const figma = readFigmaExport();
  const collected: { path: string[]; node: FigmaNode }[] = [];
  walk(figma, [], collected);

  it("colors match figma (dark/light)", () => {
    const mismatches: string[] = [];
    for (const item of collected) {
      if (item.path[0] !== "color") continue;
      const key = figmaColorKey(item.path);
      const [mode, name] = key.split(".");
      const actual = (tokens.color as Record<string, Record<string, string>>)[mode]?.[name];
      const expected = normalizeHex(String(item.node.value));
      if (!actual) {
        mismatches.push(`missing ${key}`);
        continue;
      }
      if (actual.toLowerCase() !== expected.toLowerCase()) {
        mismatches.push(`${key}: token=${actual} figma=${expected}`);
      }
    }
    expect(mismatches, mismatches.join("\n")).toEqual([]);
  });

  it("space and radius match figma", () => {
    const mismatches: string[] = [];
    for (const item of collected) {
      if (item.path[0] === "spacing" && item.path[1] === "space") {
        const name = item.path[2];
        const actual = (tokens.space as Record<string, number>)[name];
        const expected = Number(item.node.value);
        if (actual !== expected) mismatches.push(`space.${name}: token=${actual} figma=${expected}`);
      }
      if (item.path[0] === "radius" && item.path[1] === "radius") {
        const name = item.path[2];
        const actual = (tokens.radius as Record<string, number>)[name];
        const expected = Number(item.node.value);
        if (actual !== expected) mismatches.push(`radius.${name}: token=${actual} figma=${expected}`);
      }
    }
    expect(mismatches, mismatches.join("\n")).toEqual([]);
  });

  it("type size and line height match figma", () => {
    const mismatches: string[] = [];
    const styleKeys = ["display", "title-1", "title-2", "headline", "body", "callout", "caption", "overline"];
    for (const style of styleKeys) {
      const tokenKey = style.replace(/-([0-9a-z])/g, (_, c: string) => c.toUpperCase());
      const expectedSize = getByPath(figma, ["typography", "type", style, "size", "value"]);
      const expectedLine = getByPath(figma, ["typography", "type", style, "line-height", "value"]);
      const actual = (tokens.type as Record<string, { fontSize: number; lineHeight: number }>)[tokenKey];
      if (actual.fontSize !== expectedSize) mismatches.push(`${tokenKey}.fontSize: token=${actual.fontSize} figma=${String(expectedSize)}`);
      if (actual.lineHeight !== expectedLine) mismatches.push(`${tokenKey}.lineHeight: token=${actual.lineHeight} figma=${String(expectedLine)}`);
    }
    expect(mismatches, mismatches.join("\n")).toEqual([]);
  });
});
