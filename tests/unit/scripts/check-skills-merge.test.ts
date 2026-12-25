import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { reasonsToWait } from '../../../.github/scripts/check_skills_merge.mjs';

const HEAD = '4a9081d';
const GREENLIGHT = 'Greenlight - CI checks';
const GITHUB_ACTIONS = 15368;

/** The app's own pull request, as the API returns it. */
function pull(changes = {}) {
  return {
    number: 42,
    state: 'open',
    draft: false,
    commits: 1,
    user: { login: 'pesu-dev-gh-app[bot]' },
    base: { ref: 'main' },
    head: { sha: HEAD },
    ...changes,
  };
}

/** What GitHub lists for main: the required checks among rules of other types. */
function rules(names: string[] = [GREENLIGHT], appId: number | null = GITHUB_ACTIONS) {
  return [
    { type: 'deletion' },
    { type: 'pull_request', parameters: { required_approving_review_count: 1 } },
    {
      type: 'required_status_checks',
      parameters: { required_status_checks: names.map((context) => ({ context, integration_id: appId })) },
    },
  ];
}

function run(conclusion: string | null = 'success', { name = GREENLIGHT, id = 1, appId = GITHUB_ACTIONS } = {}) {
  return { id, name, conclusion, app: { id: appId } };
}

/** What stops the merge. Anything not given is as it is when the merge should happen. */
function reasons(changes = {}) {
  return reasonsToWait({ pull: pull(), rules: rules(), checkRuns: [run()], head: HEAD, ...changes });
}

describe('.github/scripts/check_skills_merge.mjs', () => {
  it("lets the app's own commit merge once the required check has passed", () => {
    expect(reasons()).toEqual([]);
  });

  it.each([
    [{ user: { login: 'contributor' } }, 'contributor opened it, not pesu-dev-gh-app[bot]'],
    [{ user: { login: 'dependabot[bot]' } }, 'dependabot[bot] opened it, not pesu-dev-gh-app[bot]'],
    [{ state: 'closed' }, 'it is closed'],
    [{ draft: true }, 'it is a draft'],
    [{ base: { ref: 'dev' } }, 'it targets dev, not main'],
    [{ head: { sha: '0000000' } }, 'it has moved on from 4a9081d'],
    [{ commits: 2 }, 'it has 2 commits, not 1'],
  ])('waits when the pull request is not the one it opened: %j', (changes, reason) => {
    expect(reasons({ pull: pull(changes) })).toEqual([reason]);
  });

  it.each([
    [[run('failure')], 'failure'],
    [[run('cancelled')], 'cancelled'],
    // Skipped is no pass: nothing was checked
    [[run('skipped')], 'skipped'],
    [[run(null)], 'not finished'],
    [[], 'missing'],
    // Another app's check of the same name does not count
    [[run('success', { appId: 1 })], 'missing'],
  ])('waits for a required check that did not pass: %j', (checkRuns, result) => {
    expect(reasons({ checkRuns })).toEqual([`the check '${GREENLIGHT}' is ${result}`]);
  });

  it.each([
    ['failure', 'success', []],
    ['success', 'failure', [`the check '${GREENLIGHT}' is failure`]],
    ['success', null, [`the check '${GREENLIGHT}' is not finished`]],
  ])('goes by the latest run of a check: %s, then %s', (older, newer, expected) => {
    const runs = [run(older, { id: 1 }), run(newer, { id: 2 })];

    expect(reasons({ checkRuns: runs })).toEqual(expected);
    expect(reasons({ checkRuns: runs.reverse() })).toEqual(expected);
  });

  it('needs every required check, and no other', () => {
    const required = rules([GREENLIGHT, 'Second']);

    expect(reasons({ rules: required, checkRuns: [run(), run('failure', { name: 'Second' })] })).toEqual([
      "the check 'Second' is failure",
    ]);
    expect(reasons({ checkRuns: [run(), run('failure', { name: 'Not required' })] })).toEqual([]);
  });

  it('accepts a check from any app when the rule names none', () => {
    expect(reasons({ rules: rules([GREENLIGHT], null), checkRuns: [run('success', { appId: 1 })] })).toEqual([]);
  });

  // Rules that could not be read must not look like rules that ask for nothing
  it.each([[[]], [[{ type: 'deletion' }]], [rules([])]])('waits when no check is required: %j', (none) => {
    expect(reasons({ rules: none })).toEqual(['no required checks were found for main']);
  });

  it.each([
    [pull(), 'merge=true\n', `Pull request #42 may merge: every check main requires passed on ${HEAD}.\n`],
    [
      pull({ draft: true, commits: 3 }),
      'merge=false\n',
      '::notice::Pull request #42 is not merged: it is a draft; it has 3 commits, not 1.\n',
    ],
  ])('reports the decision to the workflow: %j', (answer, output, message) => {
    const dir = mkdtempSync(path.join(tmpdir(), 'skills-merge-'));
    try {
      const save = (name: string, content: string) => {
        writeFileSync(path.join(dir, name), content);
        return path.join(dir, name);
      };
      const printed = execFileSync(
        process.execPath,
        [
          path.resolve('.github/scripts/check_skills_merge.mjs'),
          ...['--pull', save('pull.json', JSON.stringify(answer))],
          ...['--rules', save('rules.json', JSON.stringify(rules()))],
          ...['--check-runs', save('check_runs.json', JSON.stringify({ check_runs: [run()] }))],
          ...['--head', HEAD],
        ],
        { encoding: 'utf8', env: { ...process.env, GITHUB_OUTPUT: save('output', 'same=true\n') } }
      );

      expect(printed).toBe(message);
      expect(readFileSync(path.join(dir, 'output'), 'utf8')).toBe(`same=true\n${output}`);
    } finally {
      rmSync(dir, { recursive: true });
    }
  });
});
