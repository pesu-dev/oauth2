#!/usr/bin/env node
// Decides whether the agent skills update's pull request may merge without a person.
//
// .github/workflows/update_skills.yml merges it as a GitHub App that main's rules let through. That skips the approval
// and the required checks alike, so what still has to hold is checked here first: the pull request is the app's own,
// nobody has held it, it is only the commit the workflow compared with the change it expects, and that commit passed
// every check main requires. The approval was given in pesu-dev/skills, where the change was made.
//
// Reads what the GitHub API answered from files the workflow saved, prints the decision, and writes `merge=true` or
// `merge=false` to $GITHUB_OUTPUT. Anything missing or unexpected means no merge.
import { appendFileSync, readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

const BOT = 'pesu-dev-gh-app[bot]';
const BASE = 'main';

/** How a check ended on a commit, going by its latest run. `appId` is the app that has to report it, if any. */
function checkResult(checkRuns, name, appId) {
  const runs = checkRuns.filter((run) => run.name === name && (appId == null || run.app.id === appId));
  if (runs.length === 0) return 'missing';
  return runs.reduce((latest, run) => (run.id > latest.id ? run : latest)).conclusion ?? 'not finished';
}

/** Everything that stops the pull request from merging by itself; empty if it may merge. */
export function reasonsToWait({ pull, rules, checkRuns, head }) {
  const reasons = [];
  if (pull.user.login !== BOT) reasons.push(`${pull.user.login} opened it, not ${BOT}`);
  if (pull.state !== 'open') reasons.push(`it is ${pull.state}`);
  if (pull.draft !== false) reasons.push('it is a draft');
  if (pull.base.ref !== BASE) reasons.push(`it targets ${pull.base.ref}, not ${BASE}`);
  if (pull.head.sha !== head) reasons.push(`it has moved on from ${head}`);
  // The workflow compared only the last commit, so another one beneath it would go unseen
  if (pull.commits !== 1) reasons.push(`it has ${pull.commits} commits, not 1`);

  const required = rules
    .filter((rule) => rule.type === 'required_status_checks')
    .flatMap((rule) => rule.parameters.required_status_checks);
  if (required.length === 0) reasons.push(`no required checks were found for ${BASE}`);
  for (const { context, integration_id: appId } of required) {
    const result = checkResult(checkRuns, context, appId);
    if (result !== 'success') reasons.push(`the check '${context}' is ${result}`);
  }
  return reasons;
}

// Only execute when run directly from CLI
if (process.argv[1] && process.argv[1].endsWith('check_skills_merge.mjs')) {
  const { values } = parseArgs({
    options: {
      pull: { type: 'string' },
      rules: { type: 'string' },
      'check-runs': { type: 'string' },
      head: { type: 'string' },
    },
  });
  const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
  const pull = read(values.pull);
  const reasons = reasonsToWait({
    pull,
    rules: read(values.rules),
    checkRuns: read(values['check-runs']).check_runs,
    head: values.head,
  });
  console.log(
    reasons.length > 0
      ? `::notice::Pull request #${pull.number} is not merged: ${reasons.join('; ')}.`
      : `Pull request #${pull.number} may merge: every check ${BASE} requires passed on ${values.head}.`
  );
  appendFileSync(process.env.GITHUB_OUTPUT, `merge=${reasons.length === 0}\n`);
}
