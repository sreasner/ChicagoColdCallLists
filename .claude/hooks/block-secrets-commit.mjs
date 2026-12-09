#!/usr/bin/env node
// PreToolUse hook (Bash): blocks `git add` / `git commit` when secret files or
// secret-looking values would go into the repo.
// Exit 2 = block (stderr is shown to Claude). Exit 0 = allow. Fails open on errors.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { basename } from "node:path";

// File names that should never be committed. Templates (.env.example etc.) are fine.
const TEMPLATE = /\.(example|sample|template|dist)$/i;
const SECRET_FILE = [
  /^\.env(\..+)?$/i,                 // .env, .env.local, .env.production ...
  /\.(pem|key|p12|pfx|keystore|jks)$/i,
  /^id_(rsa|dsa|ecdsa|ed25519)$/,
  /^credentials\.json$/i,
  /^service[-_]?account.*\.json$/i,
  /^\.?secrets?\.(json|ya?ml|toml)$/i,
];

// Values that look like live credentials in added lines.
const PLACEHOLDER = /(your|xxx|changeme|example|placeholder|<|\$\{|process\.env|TODO)/i;
const SECRET_VALUE = [
  { name: "AWS access key", re: /AKIA[0-9A-Z]{16}/ },
  { name: "Anthropic/OpenAI-style key", re: /\bsk-(ant-)?[A-Za-z0-9_-]{24,}/ },
  { name: "GitHub token", re: /\b(ghp|gho|ghu|ghs|github_pat)_[A-Za-z0-9_]{20,}/ },
  { name: "Slack token", re: /\bxox[abprs]-[A-Za-z0-9-]{10,}/ },
  { name: "Stripe secret key", re: /\b(sk|rk)_live_[A-Za-z0-9]{16,}/ },
  { name: "private key block", re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { name: "database URL with password", re: /postgres(?:ql)?:\/\/[^:\s/]+:[^@\s]+@(?!localhost|127\.0\.0\.1|db:|postgres:)/ },
  { name: "secret assignment", re: /\b[A-Z0-9_]*(SERVICE_ROLE_KEY|SECRET(_KEY)?|PRIVATE_KEY|API_KEY|ACCESS_TOKEN|AUTH_TOKEN|PASSWORD)\s*[=:]\s*["']?([^\s"']{12,})/ },
];

function git(dir, args) {
  return execFileSync("git", ["-C", dir, ...args],
    { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 * 1024 * 1024 });
}
const isSecretFile = (p) => {
  const b = basename(p.trim().replace(/^"|"$/g, ""));
  return !TEMPLATE.test(b) && SECRET_FILE.some((re) => re.test(b));
};

function scanAddedLines(diff) {
  const hits = [];
  let file = "";
  for (const line of diff.split("\n")) {
    if (line.startsWith("+++ ")) { file = line.slice(6); continue; }
    if (!line.startsWith("+") || line.startsWith("+++")) continue;
    if (TEMPLATE.test(file)) continue;
    for (const { name, re } of SECRET_VALUE) {
      const m = line.match(re);
      if (!m) continue;
      if (name === "secret assignment" && PLACEHOLDER.test(m[0])) continue;
      hits.push(`${file}: ${name}`);
    }
  }
  return [...new Set(hits)];
}

function block(reason) {
  process.stderr.write(
    `Blocked by Steve's hook: ${reason}\n` +
    `Secrets belong in .env.local (git-ignored) or Railway variables. Unstage them ` +
    `(git restore --staged <file>), make sure .gitignore covers them, then try again. ` +
    `If this is a false positive, stop and tell Steve. Don't work around the hook.\n`);
  return 2;
}

function main() {
  let input;
  try { input = JSON.parse(readFileSync(0, "utf8")); } catch { return 0; }
  if (!input || input.tool_name !== "Bash") return 0;
  const cmd = String(input.tool_input?.command ?? "");
  const cwd = input.cwd || process.cwd();

  for (const seg of cmd.split(/&&|\|\||;|\n/)) {
    const m = seg.match(/\bgit\b(?:\s+-C\s+(\S+))?\s+(add|commit)\b(.*)$/);
    if (!m) continue;
    const dir = m[1] ? m[1].replace(/^["']|["']$/g, "") : cwd;
    const verb = m[2];
    const args = m[3] || "";

    if (verb === "add") {
      // Files named directly on the command line.
      const named = args.split(/\s+/).filter((a) => a && !a.startsWith("-"));
      const bad = named.filter(isSecretFile);
      if (bad.length) return block(`"git add" includes secret file(s): ${bad.join(", ")}.`);
      // Broad adds: check what would be swept in (ignored files are not listed).
      if (/(^|\s)(\.|-A|--all|-u|--update|\*)(\s|$)/.test(args) || named.some((a) => a.endsWith("/"))) {
        let status = "";
        try { status = git(dir, ["status", "--porcelain", "--untracked-files=all"]); } catch { continue; }
        const swept = status.split("\n").map((l) => l.slice(3)).filter((p) => p && isSecretFile(p));
        if (swept.length) return block(`"git add" would stage secret file(s) that aren't git-ignored: ${swept.join(", ")}.`);
      }
      continue;
    }

    // verb === "commit": check staged files (plus tracked changes if -a/--all).
    let names = "", diff = "";
    try {
      names = git(dir, ["diff", "--cached", "--name-only"]);
      diff = git(dir, ["diff", "--cached", "-U0", "--no-color"]);
      if (/(^|\s)(-[a-zA-Z]*a[a-zA-Z]*|--all)(\s|$)/.test(args)) {
        names += git(dir, ["diff", "--name-only"]);
        diff += git(dir, ["diff", "-U0", "--no-color"]);
      }
    } catch { continue; }
    const badFiles = names.split("\n").filter((p) => p && isSecretFile(p));
    if (badFiles.length) return block(`commit includes secret file(s): ${[...new Set(badFiles)].join(", ")}.`);
    const hits = scanAddedLines(diff);
    if (hits.length) return block(`commit adds what look like live credentials: ${hits.join("; ")}.`);
  }
  return 0;
}

let code = 0;
try { code = main(); } catch { code = 0; }
process.exit(code);
