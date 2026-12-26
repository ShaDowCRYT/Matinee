import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const apiDir = fileURLToPath(new URL(".", import.meta.url));

function relativeImports(file: string): string[] {
  const source = fs.readFileSync(file, "utf8");
  const matches = [...source.matchAll(/from\s+["'](\.[^"']+)["']/g)];
  return matches.map((match) => {
    const target = path.resolve(path.dirname(file), match[1]!);
    return target.endsWith(".ts") ? target : `${target}.ts`;
  });
}

function reachable(from: string, target: string): boolean {
  const visited = new Set<string>();
  const queue = [from];
  while (queue.length > 0) {
    const current = queue.shift()!;
    if (current === target) return true;
    if (visited.has(current)) continue;
    visited.add(current);
    for (const next of relativeImports(current)) {
      if (fs.existsSync(next)) queue.push(next);
    }
  }
  return false;
}

describe("api module graph", () => {
  it("keeps errors.ts and responses.ts free of a require cycle", () => {
    const errors = path.join(apiDir, "errors.ts");
    const responses = path.join(apiDir, "responses.ts");
    expect(reachable(errors, responses)).toBe(false);
    expect(reachable(responses, errors)).toBe(true);
  });
});
