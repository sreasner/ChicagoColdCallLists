#!/usr/bin/env node
// PreToolUse hook (Bash): blocks force-pushes to, and deletion of, main/master.
// Exit 2 = block (stderr is shown to Claude). Exit 0 = allow.
// Fails open: if anything unexpected happens, the command is allowed.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const PROTECTED = /\b(main|master)\b/;

function readStdin() {
  try { return JSON.parse(readFileSync(0, "utf8")); } catch { return null; }
}

function main() {
  const input = readStdin();
  if (!input || input.tool_name !== "Bash") return 0;
  const cmd = String(input.tool_input?.command ?? "");
  const cwd = input.cwd || process.cwd();

  // Split chained commands so each `git push` is judged on its own.
  for (const seg of cmd.split(/&&|\|\||;|\n|\|/)) {
    const m = seg.match(/\bgit\b(?:\s+-C\s+(\S+))?.*?\bpush\b(.*)$/);
    if (!m) continue;
    const dir = m[1] ? m[1].replace(/^["']|["']$/g, "") : cwd;
    const args = " " + m[2] + " ";

    const isForce =
      /\s(--force|--force-with-lease|--force-if-includes|--mirror)(\s|=)/.test(args) ||
      /\s-[a-zA-Z]*f[a-zA-Z]*\s/.test(args) ||   // -f, -fu, -uf ...
      /\s\+\S+/.test(args);                       // +refspec forces too
    const isDelete =
      /\s(--delete|-d)\s/.test(args) || /\s:\S+/.test(args);

    if (!isForce && !isDelete) continue;

    let hitsProtected = PROTECTED.test(args);
    if (!hitsProtected && isForce && !/\s--mirror\s/.test(args)) {
      // No explicit branch named: check the branch we're on.
      try {
        const branch = execFileSync("git", ["-C", dir, "rev-parse", "--abbrev-ref", "HEAD"],
          { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
        if (PROTECTED.test(branch)) hitsProtected = true;
      } catch { /* not a repo: leave as is */ }
    }
    if (/\s--mirror\s/.test(args)) hitsProtected = true;

    if (hitsProtected) {
      process.stderr.write(
        `Blocked by Steve's hook: "${seg.trim()}" would force-push to or delete main/master. ` +
        `Don't work around this. Push to a feature branch, or stop and ask Steve to do it himself.\n`);
      return 2;
    }
  }
  return 0;
}

let code = 0;
try { code = main(); } catch { code = 0; }
process.exit(code);
