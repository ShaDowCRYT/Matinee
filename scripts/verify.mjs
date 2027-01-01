// Copied from rota: scripts/verify.mjs (9eb0544). Changes: Matinee env keys, title, and AsyncStorage is banned everywhere (not scoped to an offline folder).
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const serverDir = path.join(root, "server");
const appDir = path.join(root, "app");
const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";
const npxCommand = process.platform === "win32" ? "npx.cmd" : "npx";

const settingsKeys = [
  "NODE_ENV",
  "PORT",
  "DATABASE_URL",
  "DATABASE_URL_DIRECT",
  "DATABASE_READ_URL",
  "REDIS_URL",
  "JWT_ACCESS_SECRET",
  "TICKET_SIGNING_SECRET",
  "TRUST_PROXY_HOPS",
  "SENTRY_DSN",
  "PUBLIC_API_URL",
  "CACHE_ENABLED",
  "RUN_WORKER",
  "TMDB_API_READ_TOKEN",
  "TMDB_BASE_URL",
  "TMDB_IMAGE_BASE_URL",
  "TMDB_REGION",
  "TMDB_LANGUAGE",
  "SERVICE_FEE_PERCENT",
  "SERVICE_FEE_MIN_CENTS",
  "FLUTTERWAVE_SECRET_KEY",
  "FLUTTERWAVE_SECRET_HASH",
  "WAITING_ROOM_ACTIVE_LIMIT",
  "WAITING_ROOM_ADMIT_PER_SECOND",
  "WAITING_ROOM_ADMISSION_SECONDS",
  "PASSWORD_BREACH_CHECK",
  "MAX_INFLIGHT_REQUESTS",
  "RATE_LIMIT_HOLD_USER_PER_MIN",
  "RATE_LIMIT_HOLD_IP_PER_MIN",
  "RATE_LIMIT_RELEASE_USER_PER_MIN",
  "RATE_LIMIT_RELEASE_IP_PER_MIN",
  "RATE_LIMIT_CHECKOUT_USER_PER_MIN",
  "RATE_LIMIT_CHECKOUT_IP_PER_MIN",
  "RATE_LIMIT_SEARCH_IP_PER_MIN",
  "RATE_LIMIT_WR_ENTER_USER_PER_MIN",
  "RATE_LIMIT_WR_ENTER_IP_PER_MIN",
];

const sensitiveKeyPattern =
  /(SECRET|TOKEN|PASSWORD|PASS|DSN|CREDENTIAL|API_?KEY|PRIVATE_?KEY|DATABASE_URL|REDIS_URL)/i;

let checksRun = 0;
let stoppedAt = "";

function log(message = "") {
  process.stdout.write(`${message}\n`);
}

function redact(text) {
  let output = String(text ?? "");
  const keys = new Set([
    ...settingsKeys,
    ...Object.keys(process.env).filter((key) => sensitiveKeyPattern.test(key)),
  ]);

  for (const key of keys) {
    const value = process.env[key];
    if (value) {
      output = output.split(value).join("[REDACTED]");
    }
  }

  return output;
}

function writeOutput(stream, text) {
  const cleaned = redact(text).replace(/\r?\n$/, "");
  if (cleaned.length > 0) {
    stream.write(`${cleaned}\n`);
  }
}

function mark(label, ok) {
  checksRun += 1;
  if (!ok) {
    stoppedAt = label;
  }
  log(`${ok ? "PASS" : "FAIL"}  ${label}`);
  return ok;
}

function executeCommand(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: options.cwd ?? root,
    env: options.env ?? process.env,
    encoding: "utf8",
    shell: process.platform === "win32",
    windowsHide: true,
    maxBuffer: 32 * 1024 * 1024,
  });

  if (result.stdout) {
    writeOutput(process.stdout, result.stdout);
  }
  if (result.stderr) {
    writeOutput(process.stderr, result.stderr);
  }
  if (result.error) {
    process.stderr.write(`${redact(result.error.message)}\n`);
  }

  return !result.error && result.status === 0;
}

function runStep(label, command, args, options = {}) {
  log(`\n${label}`);
  log(`  $ ${command} ${args.join(" ")}`);
  return mark(label, executeCommand(command, args, options));
}

function listTrackedFiles() {
  const result = spawnSync("git", ["ls-files", "-z"], {
    cwd: root,
    encoding: "utf8",
  });

  if (result.error || result.status !== 0) {
    throw new Error(result.error?.message ?? "git ls-files failed");
  }

  return result.stdout.split("\0").filter(Boolean);
}

function checkTrackedEnvNames() {
  const label = "Secret scan: no tracked .env or *.env.local";
  log("\nSecret scan: tracked file names");

  let files;
  try {
    files = listTrackedFiles();
  } catch (error) {
    process.stderr.write(`${redact(error.message)}\n`);
    return mark(label, false);
  }

  const bad = files.filter((file) => {
    const name = path.posix.basename(file.replace(/\\/g, "/"));
    return name === ".env" || name.endsWith(".env.local");
  });

  for (const file of bad) {
    log(`  Found: ${file}`);
  }

  return mark(label, bad.length === 0);
}

function checkTrackedTextForSecrets() {
  const label = "Secret scan: no tracked text with a credential string";
  log("\nSecret scan: tracked text files");
  const urlWithPassword = new RegExp(
    "(?:postgres(?:ql)?|rediss?|mysql|mongodb(?:\\+srv)?)\\:\\/\\/[^:\\/@\\s]+:[^@\\/\\s]+@",
    "i",
  );
  const flutterwaveKey = new RegExp("FLW" + "SECK[A-Za-z0-9_-]{4,}", "i");

  let files;
  try {
    files = listTrackedFiles();
  } catch (error) {
    process.stderr.write(`${redact(error.message)}\n`);
    return mark(label, false);
  }

  const hits = [];
  const unreadable = [];

  for (const file of files) {
    const absolute = path.join(root, file);
    let content;

    try {
      if (!fs.statSync(absolute).isFile()) {
        continue;
      }
      content = fs.readFileSync(absolute, "utf8");
    } catch {
      const deleted = spawnSync("git", ["ls-files", "--deleted", "--", file], {
        cwd: root,
        encoding: "utf8",
      });
      if (deleted.status === 0 && deleted.stdout.trim() === file) {
        continue;
      }
      unreadable.push(file);
      continue;
    }

    if (content.includes("\0")) {
      continue;
    }

    content.split(/\r?\n/).forEach((line, index) => {
      if (urlWithPassword.test(line) || flutterwaveKey.test(line)) {
        hits.push(`${file}:${index + 1}`);
      }
    });
  }

  for (const file of unreadable) {
    log(`  Unreadable: ${file}`);
  }
  for (const hit of hits) {
    log(`  Found: ${hit}`);
  }

  return mark(label, hits.length === 0 && unreadable.length === 0);
}

function checkEnvIgnored() {
  const label = "Secret scan: .env files are ignored by git";
  log("\nSecret scan: git ignore rules");
  const candidates = [
    ".env",
    ".env.local",
    ".env.test",
    ".env.production",
    "server/.env",
    "app/.env",
  ];
  const notIgnored = [];

  for (const file of candidates) {
    const result = spawnSync(
      "git",
      ["check-ignore", "-q", "--no-index", "--", file],
      { cwd: root, encoding: "utf8" },
    );

    if (result.error || ![0, 1].includes(result.status)) {
      process.stderr.write(
        `${redact(result.error?.message ?? "git check-ignore failed")}\n`,
      );
      return mark(label, false);
    }

    if (result.status !== 0) {
      notIgnored.push(file);
    }
  }

  for (const file of notIgnored) {
    log(`  Not ignored: ${file}`);
  }

  return mark(label, notIgnored.length === 0);
}

function checkAsyncStorageBanned() {
  const label = "Rule scan: AsyncStorage is banned";
  log("\nRule scan: AsyncStorage is banned");
  const packageName = "@react-native-async-storage/async-storage";
  const allowedFiles = new Set(["AGENTS.md", "app/AGENTS.md", "scripts/verify.mjs"]);

  let files;
  try {
    files = listTrackedFiles();
  } catch (error) {
    process.stderr.write(`${redact(error.message)}\n`);
    return mark(label, false);
  }

  const hits = [];
  for (const file of files) {
    if (allowedFiles.has(file)) {
      continue;
    }
    if (file.startsWith("docs/")) {
      continue;
    }
    const base = path.posix.basename(file.replace(/\\/g, "/"));
    if (base === "package.json" || base === "package-lock.json") {
      continue;
    }

    const absolute = path.join(root, file);
    let content;
    try {
      if (!fs.statSync(absolute).isFile()) {
        continue;
      }
      content = fs.readFileSync(absolute, "utf8");
    } catch {
      continue;
    }
    if (content.includes("\0")) {
      continue;
    }
    if (content.includes(packageName) || /\bAsyncStorage\b/.test(content)) {
      hits.push(file);
    }
  }

  for (const hit of hits) {
    log(`  Found: ${hit}`);
  }

  return mark(label, hits.length === 0);
}

function checkDesignTokenRules() {
  const label = "Rule scan: design tokens only";
  log("\nRule scan: design tokens only");
  const tokensFile = "app/src/theme/tokens.ts";
  const files = [];
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(abs);
      } else if (/\.tsx?$/.test(entry.name)) {
        files.push(abs);
      }
    }
  }
  const src = path.join(appDir, "src");
  if (fs.existsSync(src)) walk(src);

  const hits = [];
  for (const abs of files) {
    const rel = path.relative(root, abs).replace(/\\/g, "/");
    if (rel === tokensFile) continue;
    const isTest = /\.test\.(ts|tsx)$/.test(rel);
    const lines = fs.readFileSync(abs, "utf8").split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const code = (lines[i] ?? "").replace(/\/\/.*$/, "");
      if (/(#[0-9a-fA-F]{3,8}\b|\brgba?\s*\()/.test(code)) {
        hits.push(`${rel}:${i + 1}: color literal`);
      }
      if (!isTest && /\b(fontSize|fontFamily)\s*:/.test(code)) {
        hits.push(`${rel}:${i + 1}: raw typography`);
      }
      if (!isTest && /\bborderRadius\s*:\s*\d/.test(code)) {
        hits.push(`${rel}:${i + 1}: raw borderRadius`);
      }
      if (!isTest && /\b(padding[A-Za-z]*|margin[A-Za-z]*|gap|rowGap|columnGap)\s*:\s*-?\d/.test(code)) {
        hits.push(`${rel}:${i + 1}: raw spacing`);
      }
    }
  }
  for (const hit of hits) {
    log(`  Found: ${hit}`);
  }
  return mark(label, hits.length === 0);
}

function collectSourceFiles(rootDir, extensions) {
  const files = [];
  if (!fs.existsSync(rootDir)) return files;
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (
        entry.isDirectory() &&
        ["node_modules", ".expo", ".git", "dist", "coverage", "build"].includes(entry.name)
      ) {
        continue;
      }
      const abs = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(abs);
      } else if (extensions.some((extension) => entry.name.endsWith(extension))) {
        files.push(abs);
      }
    }
  }
  walk(rootDir);
  return files;
}

function checkPressableRoles() {
  const label = "Rule scan: every Pressable has accessibilityRole";
  log("\nRule scan: every Pressable has accessibilityRole");
  const files = collectSourceFiles(path.join(appDir, "src"), [".tsx", ".ts"]).filter(
    (abs) => !/\.test\.(ts|tsx)$/.test(abs),
  );
  const hits = [];

  for (const abs of files) {
    const rel = path.relative(root, abs).replace(/\\/g, "/");
    const content = fs.readFileSync(abs, "utf8");
    const tagPattern = /<(Pressable|TouchableOpacity)\b/g;
    let match;
    while ((match = tagPattern.exec(content)) !== null) {
      let index = tagPattern.lastIndex;
      let depth = 0;
      let quote = null;
      let escaped = false;
      let end = -1;
      for (; index < content.length; index += 1) {
        const char = content[index];
        if (quote !== null) {
          if (escaped) {
            escaped = false;
          } else if (char === "\\") {
            escaped = true;
          } else if (char === quote) {
            quote = null;
          }
          continue;
        }
        if (char === '"' || char === "'" || char === "`") {
          quote = char;
        } else if (char === "{") {
          depth += 1;
        } else if (char === "}") {
          if (depth > 0) depth -= 1;
        } else if (char === ">" && depth === 0) {
          end = index;
          break;
        }
      }
      if (end < 0) continue;
      const tag = content.slice(match.index, end + 1);
      if (!/\baccessibilityRole\s*=/.test(tag)) {
        const line = content.slice(0, match.index).split(/\r?\n/).length;
        hits.push(`${rel}:${line}`);
      }
      tagPattern.lastIndex = end + 1;
    }
  }

  for (const hit of hits) {
    log(`  Found: ${hit}`);
  }
  return mark(label, hits.length === 0);
}

function checkExpoPublicVarRules() {
  const label = "Rule scan: EXPO_PUBLIC_ names never contain KEY, SECRET, TOKEN or PASSWORD";
  log("\nRule scan: EXPO_PUBLIC_ variable names");
  const forbidden = /(KEY|SECRET|TOKEN|PASSWORD)/i;
  const allowedByDesign = new Set(["EXPO_PUBLIC_SENTRY_DSN"]);
  const files = collectSourceFiles(appDir, [".ts", ".tsx", ".js", ".json", ".example", ".env"]);
  for (const extra of [path.join(appDir, ".env.example"), path.join(appDir, ".env")]) {
    if (fs.existsSync(extra) && fs.statSync(extra).isFile()) files.push(extra);
  }
  const hits = [];
  const seen = new Set();

  for (const abs of files) {
    let content;
    try {
      content = fs.readFileSync(abs, "utf8");
    } catch {
      continue;
    }
    if (content.includes("\0")) continue;
    const rel = path.relative(root, abs).replace(/\\/g, "/");
    const namePattern = /\bEXPO_PUBLIC_[A-Z0-9_]+\b/g;
    let match;
    while ((match = namePattern.exec(content)) !== null) {
      const name = match[0];
      if (allowedByDesign.has(name)) continue;
      if (!forbidden.test(name)) continue;
      const key = `${rel}:${name}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const line = content.slice(0, match.index).split(/\r?\n/).length;
      hits.push(`${rel}:${line}: ${name}`);
    }
  }

  for (const hit of hits) {
    log(`  Found: ${hit}`);
  }
  return mark(label, hits.length === 0);
}

function isEnvFile(name) {
  return (
    name === ".env" ||
    (name.startsWith(".env.") && name !== ".env.example") ||
    name.endsWith(".env.local")
  );
}

function hideEnvFiles() {
  const hidden = [];
  const suffix = `.verify-hidden-${process.pid}`;

  for (const directory of [root, serverDir, appDir]) {
    if (!fs.existsSync(directory)) {
      continue;
    }

    const names = fs
      .readdirSync(directory, { withFileTypes: true })
      .filter((entry) => entry.isFile() || entry.isSymbolicLink())
      .map((entry) => entry.name)
      .filter(isEnvFile);

    for (const name of names) {
      const original = path.join(directory, name);
      const backup = path.join(directory, `${name}${suffix}`);
      if (fs.existsSync(backup)) {
        throw new Error("A temporary hidden file name is already in use.");
      }
      fs.renameSync(original, backup);
      hidden.push({ original, backup });
    }
  }

  return hidden;
}

function restoreEnvFiles(hidden) {
  for (let index = hidden.length - 1; index >= 0; index -= 1) {
    fs.renameSync(hidden[index].backup, hidden[index].original);
  }
}

function runIsolatedServerTests() {
  const label = "Test isolation: server tests with no settings or .env";
  log(`\n${label}`);
  const env = { ...process.env };
  for (const key of settingsKeys) {
    delete env[key];
  }
  delete env.DOTENV_CONFIG_PATH;

  let hidden = [];
  let ok = false;

  try {
    hidden = hideEnvFiles();
    log(`  Hid ${hidden.length} local env file(s) for this check.`);
    log(`  $ ${npmCommand} test`);
    ok = executeCommand(npmCommand, ["test"], { cwd: serverDir, env });
  } catch (error) {
    process.stderr.write(`${redact(error.message)}\n`);
    ok = false;
  } finally {
    try {
      restoreEnvFiles(hidden);
    } catch (error) {
      process.stderr.write(`${redact(error.message)}\n`);
      ok = false;
    }
  }

  return mark(label, ok);
}

function finish(passed = false) {
  log("\n=== Summary ===");
  log(`Checks run: ${checksRun}`);
  log(`Result: ${passed ? "PASS" : "FAIL"}`);
  if (!passed) {
    log(`Stopped at: ${stoppedAt}`);
    process.exitCode = 1;
  }
}

function main() {
  log("Matinee verification");

  if (
    !runStep("server: npm run build", npmCommand, ["run", "build"], {
      cwd: serverDir,
    })
  ) {
    return finish();
  }
  if (
    !runStep("server: npx tsc --noEmit", npxCommand, ["tsc", "--noEmit"], {
      cwd: serverDir,
    })
  ) {
    return finish();
  }
  if (
    !runStep("server: npm run lint", npmCommand, ["run", "lint"], {
      cwd: serverDir,
    })
  ) {
    return finish();
  }
  if (
    !runStep("server: npm test", npmCommand, ["test"], { cwd: serverDir })
  ) {
    return finish();
  }

  if (
    !runStep("app: npx tsc --noEmit", npxCommand, ["tsc", "--noEmit"], {
      cwd: appDir,
    })
  ) {
    return finish();
  }
  if (
    !runStep("app: npm run lint", npmCommand, ["run", "lint"], { cwd: appDir })
  ) {
    return finish();
  }
  if (!runStep("app: npm test", npmCommand, ["test"], { cwd: appDir })) {
    return finish();
  }

  if (!checkTrackedEnvNames()) {
    return finish();
  }
  if (!checkTrackedTextForSecrets()) {
    return finish();
  }
  if (!checkEnvIgnored()) {
    return finish();
  }
  if (!checkAsyncStorageBanned()) {
    return finish();
  }
  if (!checkDesignTokenRules()) {
    return finish();
  }
  if (!checkPressableRoles()) {
    return finish();
  }
  if (!checkExpoPublicVarRules()) {
    return finish();
  }
  if (!runIsolatedServerTests()) {
    return finish();
  }

  return finish(true);
}

main();

