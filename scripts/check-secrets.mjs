#!/usr/bin/env node
/**
 * Blocks accidental secret commits. Runs from .githooks/pre-commit.
 * Only checks staged files, so it is fast and safe to run on every commit.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const staged = execFileSync("git", ["diff", "--cached", "--name-only", "--diff-filter=ACM"], {
  encoding: "utf8",
})
  .split(/\r?\n/)
  .filter(Boolean);

const blockedNames = staged.filter((file) => {
  const base = file.split("/").pop() ?? file;
  if (base === ".env.example") return false;
  return base === ".env" || base.startsWith(".env.");
});

const secretPatterns = [
  { name: "Google API key", re: /AIza[0-9A-Za-z_-]{35}/ },
  { name: "Gemini key assignment", re: /GEMINI_API_KEY\s*=\s*["']?[A-Za-z0-9_-]{10,}/ },
  { name: "Private key", re: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
  { name: "GitHub token", re: /gh[pousr]_[A-Za-z0-9]{20,}/ },
];

const findings = [];

for (const file of staged) {
  if (blockedNames.includes(file)) {
    findings.push(`${file}: environment files must not be committed`);
    continue;
  }
  try {
    const text = readFileSync(file, "utf8");
    for (const pattern of secretPatterns) {
      if (pattern.re.test(text)) {
        findings.push(`${file}: possible ${pattern.name}`);
      }
    }
  } catch {
    continue;
  }
}

if (findings.length > 0) {
  console.error("\nCommit blocked by scripts/check-secrets.mjs:\n");
  for (const finding of findings) console.error(`  - ${finding}`);
  console.error("\nRemove the secret, rotate it if it was real, and stage again.\n");
  process.exit(1);
}

console.log("Secret guard: staged files look clean.");
