#!/usr/bin/env node
// Generates the GitHub Copilot custom agents in .github/agents/ from the roles in the agent skills submodule.
// GitHub.com does not read files through a submodule, so Copilot's agent picker needs a real file per role here.
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ROLES_PATH = '.agents/pesudev-skills/oauth2/agents';
const AGENTS_PATH = '.github/agents';
const FIX_COMMAND = 'node scripts/sync_agents.mjs';

/** The role's YAML frontmatter with its `---` lines, copied as it is written rather than parsed. */
export function readFrontmatter(name, text) {
  if (!text.startsWith('---\n')) throw new Error(`${name} has no YAML frontmatter`);
  const end = text.indexOf('\n---\n', 4);
  if (end === -1) throw new Error(`${name} has an unterminated YAML frontmatter block`);
  return text.slice(0, end + '\n---\n'.length);
}

/** The custom agent for a role. It only points at the role file, which stays the one definition. */
export function renderAgent(role, text) {
  const rolePath = `${ROLES_PATH}/${role}.md`;
  return `${readFrontmatter(rolePath, text)}
<!-- Generated from ${rolePath} by \`${FIX_COMMAND}\`. Do not edit. -->

You are the \`${role}\` role. Read \`${rolePath}\` and follow it exactly: it is your full definition.
If \`.agents/pesudev-skills\` is empty, run \`git submodule update --init\` first.
\`AGENTS.md\` has the rules that always apply.
`;
}

function readFiles(dir, suffix) {
  let names;
  try {
    names = readdirSync(dir);
  } catch (err) {
    if (err.code === 'ENOENT') return new Map();
    throw err;
  }
  const files = names.filter((name) => name.endsWith(suffix)).sort();
  return new Map(files.map((name) => [name, readFileSync(path.join(dir, name), 'utf8')]));
}

/**
 * Brings the agents in line with the roles, or with `check` only reports the differences.
 * Returns the lines to print, and whether the agents are in line now.
 */
export function syncAgents({
  rolesDir = path.join(REPO_ROOT, ROLES_PATH),
  agentsDir = path.join(REPO_ROOT, AGENTS_PATH),
  check = false,
} = {}) {
  const roles = readFiles(rolesDir, '.md');
  // The folder of a submodule that is not checked out is empty. That must not delete every agent.
  if (roles.size === 0) {
    return { ok: false, messages: [`No roles found in ${rolesDir}. Run \`git submodule update --init\` first.`] };
  }

  const expected = new Map(
    [...roles].map(([file, text]) => {
      const role = file.slice(0, -'.md'.length);
      return [`${role}.agent.md`, renderAgent(role, text)];
    })
  );
  const actual = readFiles(agentsDir, '.agent.md');
  const stale = [...expected.keys()].filter((name) => actual.get(name) !== expected.get(name));
  const extra = [...actual.keys()].filter((name) => !expected.has(name));

  if (check) {
    const messages = [
      ...stale.map((name) => `${AGENTS_PATH}/${name} is ${actual.has(name) ? 'out of date' : 'missing'}`),
      ...extra.map((name) => `${AGENTS_PATH}/${name} belongs to no role`),
    ];
    if (messages.length === 0) return { ok: true, messages: ['The Copilot agents match the roles.'] };
    return { ok: false, messages: [...messages, `Run \`${FIX_COMMAND}\` and commit ${AGENTS_PATH}/.`] };
  }

  mkdirSync(agentsDir, { recursive: true });
  for (const name of stale) writeFileSync(path.join(agentsDir, name), expected.get(name));
  for (const name of extra) rmSync(path.join(agentsDir, name));
  return {
    ok: true,
    messages: [
      ...stale.map((name) => `Wrote ${AGENTS_PATH}/${name}`),
      ...extra.map((name) => `Removed ${AGENTS_PATH}/${name}`),
    ],
  };
}

// Only execute when run directly from CLI
if (process.argv[1] && process.argv[1].endsWith('sync_agents.mjs')) {
  const args = process.argv.slice(2);
  if (args.some((arg) => arg !== '--check')) {
    console.error('Usage: node scripts/sync_agents.mjs [--check]');
    process.exit(2);
  }
  const { ok, messages } = syncAgents({ check: args.includes('--check') });
  for (const message of messages) (ok ? console.log : console.error)(message);
  process.exit(ok ? 0 : 1);
}
