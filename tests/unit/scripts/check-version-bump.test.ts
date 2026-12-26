import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { isGreaterThan, parseSemver } from '../../../scripts/check_version_bump.mjs';

const hasGit = spawnSync('git', ['--version']).status === 0;

describe('scripts/check_version_bump.mjs', () => {
  it.each([
    ['1.0.1', '1.0.0', true],
    ['1.10.0', '1.9.9', true],
    ['2.0.0', '1.99.99', true],
    ['1.0.0', '1.0.0-rc.1', true],
    ['1.0.0', '1.0.0', false],
    ['1.0.0-rc.1', '1.0.0', false],
    ['1.9.9', '1.10.0', false],
  ])('%s is above %s: %s', (a, b, expected) => {
    expect(isGreaterThan(parseSemver(a), parseSemver(b))).toBe(expected);
  });

  // Real repositories, because the answer depends on what git finds in the clone CI makes. The Docker image that
  // runs the tests on a machine without Node has no git.
  describe.skipIf(!hasGit)('in a clone', () => {
    let dir: string;
    let origin: string;

    const git = (cwd: string, ...args: string[]) =>
      execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], {
        cwd,
        encoding: 'utf8',
        stdio: ['pipe', 'pipe', 'pipe'],
      }).trim();

    /** Commits files to the current branch of `origin` and returns the commit. */
    const commit = (files: Record<string, string>) => {
      for (const [name, text] of Object.entries(files)) {
        mkdirSync(path.dirname(path.join(origin, name)), { recursive: true });
        writeFileSync(path.join(origin, name), text);
      }
      git(origin, 'add', '--all');
      git(origin, 'commit', '--quiet', '--message', 'change');
      return git(origin, 'rev-parse', 'HEAD');
    };

    const version = (value: string) => ({ 'package.json': JSON.stringify({ version: value }) });

    /** Runs the script on a ref, in a clone like the one actions/checkout makes with a depth of 2, or in a full one. */
    const check = (ref: string, env: Record<string, string> = {}, full = false) => {
      const clone = path.join(dir, `clone-of-${ref}`);
      if (full) {
        git(dir, 'clone', '--quiet', '--branch', ref, origin, clone);
      } else {
        git(dir, 'init', '--quiet', clone);
        git(clone, 'remote', 'add', 'origin', `file://${origin}`);
        git(clone, 'fetch', '--quiet', '--no-tags', '--depth=2', 'origin', ref);
        git(clone, 'checkout', '--quiet', '--detach', 'FETCH_HEAD');
      }
      // CI sets these for its own run, which is not the one being tested
      const unset = { EVENT_NAME: '', GITHUB_EVENT_NAME: '', BASE_REF: '', GITHUB_BASE_REF: '', BEFORE_SHA: '' };
      const result = spawnSync(process.execPath, ['scripts/check_version_bump.mjs'], {
        cwd: clone,
        encoding: 'utf8',
        env: { ...process.env, ...unset, ...env },
      });
      return { passed: result.status === 0, output: result.stdout + result.stderr, clone };
    };

    /** Merges a branch into main on a branch of its own, like the commit GitHub tests a pull request on. */
    const mergeRef = (branch: string) => {
      git(origin, 'switch', '--quiet', '--create', 'merge', 'main');
      git(origin, 'merge', '--quiet', '--no-ff', '--message', 'merge', branch);
      return 'merge';
    };

    beforeEach(() => {
      dir = mkdtempSync(path.join(tmpdir(), 'version-bump-'));
      origin = path.join(dir, 'origin');
      mkdirSync(path.join(origin, 'scripts'), { recursive: true });
      copyFileSync('scripts/check_version_bump.mjs', path.join(origin, 'scripts/check_version_bump.mjs'));
      git(origin, 'init', '--quiet', '--initial-branch=main');
      commit({ ...version('1.0.0'), 'src/app.ts': 'one' });
      commit({ 'README.md': 'second commit' });
    });

    afterEach(() => {
      rmSync(dir, { recursive: true });
    });

    const PULL_REQUEST = { EVENT_NAME: 'pull_request', BASE_REF: 'main' };

    it.each([
      ['a raised version', { ...version('1.0.1'), 'src/app.ts': 'two' }, true],
      ['the same version', { 'src/app.ts': 'two' }, false],
      ['only the agent skills', { '.agents/pesudev-skills': 'new', '.github/agents/planner.agent.md': 'new' }, true],
      ['the agent skills and a workflow', { '.agents/pesudev-skills': 'new', '.github/workflows/ci.yml': 'new' }, false],
      ['a folder with a similar name', { '.agents-old/notes.md': 'new' }, false],
    ])('on a pull request with %s', (_, files, passes) => {
      git(origin, 'switch', '--quiet', '--create', 'change');
      commit(files as Record<string, string>);

      expect(check(mergeRef('change'), PULL_REQUEST).passed).toBe(passes);
    });

    it('needs a version for a file moved from the app to the agent skills', () => {
      git(origin, 'switch', '--quiet', '--create', 'change');
      mkdirSync(path.join(origin, '.agents'));
      git(origin, 'mv', 'src/app.ts', '.agents/app.ts');
      commit({});

      expect(check(mergeRef('change'), PULL_REQUEST).passed).toBe(false);
    });

    it('goes by the pull request alone when main has moved on', () => {
      git(origin, 'switch', '--quiet', '--create', 'change');
      commit({ '.agents/pesudev-skills': 'new' });
      const merged = mergeRef('change');
      git(origin, 'switch', '--quiet', 'main');
      commit({ ...version('1.1.0'), 'src/app.ts': 'two' });

      expect(check(merged, PULL_REQUEST).passed).toBe(true);
    });

    it.each([
      ['only the agent skills', { '.agents/pesudev-skills': 'new' }, true],
      ['the app', { 'src/app.ts': 'two' }, false],
    ])('in the merge queue and after the merge, with %s', (_, files, passes) => {
      const before = git(origin, 'rev-parse', 'main');
      git(origin, 'switch', '--quiet', '--create', 'queue');
      commit(files as Record<string, string>);
      expect(check('queue', { EVENT_NAME: 'merge_group', BASE_REF: '' }).passed).toBe(passes);

      git(origin, 'switch', '--quiet', 'main');
      git(origin, 'merge', '--quiet', '--ff-only', 'queue');
      expect(check('main', { EVENT_NAME: 'push', BEFORE_SHA: before }).passed).toBe(passes);
    });

    it('sees every commit of a push, not only the last', () => {
      const before = git(origin, 'rev-parse', 'main');
      commit({ 'src/app.ts': 'two' });
      commit({ '.agents/pesudev-skills': 'new' });
      commit({ '.agents/pesudev-skills': 'newer' });

      expect(check('main', { EVENT_NAME: 'push', BEFORE_SHA: before }).passed).toBe(false);
    });

    it('needs a version when it cannot tell what a push changed', () => {
      commit({ '.agents/pesudev-skills': 'new' });

      expect(check('main', { EVENT_NAME: 'push', BEFORE_SHA: '0'.repeat(40) }).passed).toBe(false);
    });

    it('works by hand on a branch, and leaves the history of a full clone alone', () => {
      git(origin, 'switch', '--quiet', '--create', 'change');
      commit({ '.agents/pesudev-skills': 'new' });

      const { passed, clone } = check('change', {}, true);

      expect(passed).toBe(true);
      expect(git(clone, 'rev-parse', '--is-shallow-repository')).toBe('false');
      expect(git(clone, 'rev-list', '--count', 'HEAD')).toBe('3');
    });

    it('says what to do when the version is missing', () => {
      git(origin, 'switch', '--quiet', '--create', 'change');
      commit({ 'src/app.ts': 'two' });

      expect(check('change', {}, true).output).toContain('pnpm version patch');
    });
  });
});
