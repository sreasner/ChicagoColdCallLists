#!/usr/bin/env node
// PreToolUse hook (Bash + database MCP tools): blocks destructive SQL and
// database-reset commands unless they clearly target a local database.
// Exit 2 = block (stderr is shown to Claude). Exit 0 = allow. Fails open on errors.
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

// Destructive statements, checked one statement at a time.
function destructiveStatements(sql) {
  const found = [];
  const clean = sql.replace(/--[^\n]*/g, " ").replace(/\/\*[\s\S]*?\*\//g, " ");
  for (const raw of clean.split(";")) {
    const s = raw.replace(/\s+/g, " ").trim();
    if (!s) continue;
    if (/\bDROP\s+(TABLE|SCHEMA|DATABASE|VIEW|MATERIALIZED\s+VIEW|TYPE|FUNCTION|EXTENSION|POLICY|TRIGGER|INDEX|SEQUENCE)\b/i.test(s)) found.push(s);
    else if (/\bTRUNCATE\b/i.test(s)) found.push(s);
    else if (/\bALTER\s+TABLE\b.*\bDROP\s+(COLUMN|CONSTRAINT)\b/i.test(s)) found.push(s);
    else if (/\bDELETE\s+FROM\b/i.test(s) && !/\bWHERE\b/i.test(s)) found.push(s);
    else if (/\bUPDATE\s+\S+\s+SET\b/i.test(s) && !/\bWHERE\b/i.test(s)) found.push(s);
  }
  return found;
}

// CLI commands that wipe or force-reset a database.
const RESET_COMMANDS = [
  { re: /\bsupabase\s+db\s+reset\b.*(--linked|--db-url)/, what: "supabase db reset against a hosted project" },
  { re: /\bprisma\s+migrate\s+reset\b/, what: "prisma migrate reset" },
  { re: /\bprisma\s+db\s+push\b.*(--force-reset|--accept-data-loss)/, what: "prisma db push with data loss" },
  { re: /\bdrizzle-kit\s+drop\b/, what: "drizzle-kit drop" },
  { re: /\bdropdb\b/, what: "dropdb" },
];

const LOCAL = /(localhost|127\.0\.0\.1|::1|host\.docker\.internal|@db:|@postgres:)/;

function block(what, detail) {
  process.stderr.write(
    `Blocked by Steve's hook: ${what} on a database that isn't clearly local.\n` +
    (detail ? `${detail}\n` : "") +
    `Don't work around this. If it's really intended, stop, explain exactly what will be lost, ` +
    `and ask Steve to run it himself. For schema changes, write a migration file instead.\n`);
  return 2;
}

function main() {
  let input;
  try { input = JSON.parse(readFileSync(0, "utf8")); } catch { return 0; }
  if (!input) return 0;
  const tool = String(input.tool_name || "");
  const ti = input.tool_input || {};
  const cwd = input.cwd || process.cwd();

  // Database MCP tools (e.g. Supabase execute_sql / apply_migration) always hit a hosted DB.
  if (tool.startsWith("mcp__")) {
    const sql = [ti.query, ti.sql, ti.statement, ti.migration].filter(Boolean).join(";\n")
      || JSON.stringify(ti);
    const bad = destructiveStatements(sql);
    if (bad.length) return block(`destructive SQL via ${tool}`, `Statement: ${bad[0].slice(0, 200)}`);
    return 0;
  }

  if (tool !== "Bash") return 0;
  const cmd = String(ti.command ?? "");

  for (const seg of cmd.split(/&&|\|\||;\s*\n|\n/)) {
    for (const { re, what } of RESET_COMMANDS) {
      if (re.test(seg) && !LOCAL.test(seg)) return block(what, `Command: ${seg.trim().slice(0, 200)}`);
    }
  }

  // SQL run through a client (psql, supabase db execute, railway run psql, etc.).
  if (/\b(psql|pgcli|supabase\s+db\s+(execute|query)|railway\s+(run|connect))\b/.test(cmd)) {
    let sql = cmd;
    // Also read SQL files passed with -f / --file.
    for (const m of cmd.matchAll(/(?:\s-f\s+|--file[=\s]+)(["']?)([^\s"']+)\1/g)) {
      const p = resolve(cwd, m[2]);
      if (existsSync(p)) { try { sql += ";\n" + readFileSync(p, "utf8"); } catch {} }
    }
    const bad = destructiveStatements(sql);
    if (bad.length && !LOCAL.test(cmd)) {
      return block("destructive SQL", `Statement: ${bad[0].slice(0, 200)}`);
    }
  }
  return 0;
}

let code = 0;
try { code = main(); } catch { code = 0; }
process.exit(code);
