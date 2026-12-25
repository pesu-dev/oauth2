import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readFrontmatter, syncAgents } from '../../../scripts/sync_agents.mjs';

const PLANNER = '---\nname: planner\ndescription: Plans.\ntools: ["read", "search"]\n---\n\n# Planner\n\nPlan it.\n';
const REVIEWER = '---\nname: reviewer\ndescription: Reviews.\n---\n\n# Reviewer\n';

describe('scripts/sync_agents.mjs', () => {
  let dir: string;
  let rolesDir: string;
  let agentsDir: string;

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'sync-agents-'));
    rolesDir = path.join(dir, 'roles');
    agentsDir = path.join(dir, 'agents');
    mkdirSync(rolesDir);
    writeFileSync(path.join(rolesDir, 'planner.md'), PLANNER);
    writeFileSync(path.join(rolesDir, 'reviewer.md'), REVIEWER);
  });

  afterEach(() => {
    rmSync(dir, { recursive: true });
  });

  const agent = (name: string) => path.join(agentsDir, `${name}.agent.md`);

  it('writes one agent per role: its frontmatter as written, and where the full role is', () => {
    expect(syncAgents({ rolesDir, agentsDir }).ok).toBe(true);

    expect(readdirSync(agentsDir).sort()).toEqual(['planner.agent.md', 'reviewer.agent.md']);
    const text = readFileSync(agent('planner'), 'utf8');
    expect(text.startsWith('---\nname: planner\ndescription: Plans.\ntools: ["read", "search"]\n---\n\n')).toBe(true);
    expect(text).toContain('Read `.agents/pesudev-skills/oauth2/agents/planner.md`');
    expect(text).not.toContain('Plan it.');
  });

  it('rewrites an agent that differs, removes one without a role, and leaves the rest alone', () => {
    syncAgents({ rolesDir, agentsDir });
    writeFileSync(agent('planner'), 'edited by hand');
    writeFileSync(agent('old'), 'its role is gone');

    expect(syncAgents({ rolesDir, agentsDir })).toEqual({
      ok: true,
      messages: ['Wrote .github/agents/planner.agent.md', 'Removed .github/agents/old.agent.md'],
    });
    expect(syncAgents({ rolesDir, agentsDir, check: true }).ok).toBe(true);
  });

  it.each([
    ['is missing', () => rmSync(agent('planner'))],
    ['is out of date', () => writeFileSync(path.join(rolesDir, 'planner.md'), PLANNER.replace('Plans.', 'Plans well.'))],
    ['belongs to no role', () => writeFileSync(agent('planner-2'), 'its role is gone')],
  ])('--check fails and writes nothing when an agent %s', (problem, change) => {
    syncAgents({ rolesDir, agentsDir });
    change();
    const before = readdirSync(agentsDir).map((name) => readFileSync(path.join(agentsDir, name), 'utf8'));

    const { ok, messages } = syncAgents({ rolesDir, agentsDir, check: true });

    expect(ok).toBe(false);
    expect(messages).toHaveLength(2);
    expect(messages[0]).toMatch(new RegExp(`^\\.github/agents/planner.*\\.agent\\.md ${problem}$`));
    expect(readdirSync(agentsDir).map((name) => readFileSync(path.join(agentsDir, name), 'utf8'))).toEqual(before);
  });

  it('does not mind a change to what a role says below its frontmatter', () => {
    syncAgents({ rolesDir, agentsDir });
    writeFileSync(path.join(rolesDir, 'planner.md'), PLANNER.replace('Plan it.', 'Plan it twice.'));

    expect(syncAgents({ rolesDir, agentsDir, check: true }).ok).toBe(true);
  });

  it.each(['empty', 'absent'])('fails and keeps the agents when the submodule is %s', (state) => {
    syncAgents({ rolesDir, agentsDir });
    rmSync(rolesDir, { recursive: true });
    if (state === 'empty') mkdirSync(rolesDir);

    for (const check of [true, false]) {
      const { ok, messages } = syncAgents({ rolesDir, agentsDir, check });
      expect(ok).toBe(false);
      expect(messages[0]).toContain('git submodule update --init');
    }
    expect(readdirSync(agentsDir)).toHaveLength(2);
  });

  it.each([
    ['# Planner\n', 'has no YAML frontmatter'],
    ['---\nname: planner\n', 'has an unterminated YAML frontmatter block'],
  ])('refuses a role without a frontmatter block: %j', (text, problem) => {
    expect(() => readFrontmatter('planner.md', text)).toThrow(`planner.md ${problem}`);
  });
});
