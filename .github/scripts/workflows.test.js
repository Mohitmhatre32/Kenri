const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const dir = path.join(__dirname, '..', 'workflows');
const workflows = fs.readdirSync(dir)
  .filter((name) => /\.ya?ml$/.test(name))
  .map((name) => ({ name, source: fs.readFileSync(path.join(dir, name), 'utf8').replace(/\r\n/g, '\n') }));

// Each job is a two-space key under `jobs:`; its own keys sit at four spaces.
function jobsOf(source) {
  const body = source.split(/^jobs:.*\n/m)[1] ?? '';
  return body.split(/^(?=  [\w-]+:)/m).filter((block) => /^  [\w-]+:/.test(block));
}

test('workflows are found and every one defines a job', () => {
  assert.ok(workflows.length > 0);
  for (const { name, source } of workflows) assert.ok(jobsOf(source).length > 0, name);
});

test('actions are pinned to full commit SHAs', () => {
  for (const { name, source } of workflows) {
    for (const [, ref] of source.matchAll(/^\s*(?:- )?uses:\s*["']?([^\s"'#]+)/gm)) {
      if (ref.startsWith('./')) continue;
      assert.match(ref, /@[0-9a-f]{40}$/, `${name}: ${ref}`);
    }
  }
});

test('permissions are empty at the top level and declared on every job', () => {
  for (const { name, source } of workflows) {
    assert.match(source, /^permissions: \{\}$/m, `${name}: top-level permissions must be {}`);
    for (const job of jobsOf(source)) {
      assert.match(job, /^    permissions:/m, `${name}: job ${job.split(':')[0].trim()} must declare permissions`);
    }
  }
});

test('pull_request_target is never used', () => {
  for (const { name, source } of workflows) assert.doesNotMatch(source, /^\s*pull_request_target:/m, name);
});

test('Go versions come from .go-version or go.work', () => {
  for (const { name, source } of workflows) {
    assert.doesNotMatch(source, /^\s*go-version:/m, `${name}: use go-version-file`);
    const setups = source.match(/uses: actions\/setup-go@/g) ?? [];
    const files = source.match(/^\s*go-version-file: (?:\.go-version|go\.work)$/gm) ?? [];
    assert.equal(files.length, setups.length, name);
  }
});

test('non-reusable jobs declare explicit timeout-minutes', () => {
  for (const { name, source } of workflows) {
    for (const job of jobsOf(source)) {
      if (/^    uses:/m.test(job)) continue;
      assert.match(job, /^    timeout-minutes:\s*\d+/m, `${name}: job ${job.split(':')[0].trim()} must declare timeout-minutes`);
    }
  }
});

test('pull_request workflows declare concurrency groups', () => {
  for (const { name, source } of workflows) {
    if (/^\s*pull_request:/m.test(source)) {
      assert.match(source, /^concurrency:/m, `${name}: pull_request workflow must declare concurrency`);
    }
  }
});

test('global pnpm installs disable package lifecycle scripts', () => {
  for (const name of ['verify-all.yml', 'deploy-vercel.yml']) {
    const workflow = workflows.find((entry) => entry.name === name);
    assert.ok(workflow, `missing ${name}`);
    assert.match(workflow.source, /npm install --global pnpm@\S+ --ignore-scripts/);
  }
});

test('monitor reports use runner temp and tracking issues are filtered by title and marker', () => {
  const workflow = workflows.find((entry) => entry.name === 'monitor-freshness.yml');
  assert.ok(workflow);
  assert.match(workflow.source, /output_file="\$RUNNER_TEMP\/monitor-report\.json"/);
  assert.match(workflow.source, /stderr_file="\$RUNNER_TEMP\/monitor-report\.stderr\.txt"/);
  assert.match(workflow.source, /path: \$\{\{ runner\.temp \}\}\/monitor-report\.json/);
  assert.doesNotMatch(workflow.source, /\.monitor-cache\/report/);
  assert.match(workflow.source, /--search "\$title in:title"/);
  assert.match(workflow.source, /contains\(\$marker\)/);
  assert.doesNotMatch(workflow.source, /--search "\$marker in:body"/);
});

test('stale reminder dry runs do not remove labels', () => {
  const workflow = workflows.find((entry) => entry.name === 'stale-reminders.yml');
  assert.ok(workflow);
  assert.match(workflow.source, /if \(!DRY_RUN\) \{\s+await github\.rest\.issues\s+\.removeLabel/);
});

test('issue claim commands are trimmed, case-insensitive, and allowlisted', () => {
  const workflow = workflows.find((entry) => entry.name === 'issue-claim.yml');
  assert.ok(workflow);
  assert.match(workflow.source, /if: \$\{\{ !github\.event\.issue\.pull_request \}\}/);
  assert.match(workflow.source, /const body = \(context\.payload\.comment\.body \|\| ''\)\.trim\(\)/);
  assert.match(workflow.source, /body\.split\(\/\\s\+\/\)\[0\]\.toLowerCase\(\)/);
  assert.match(workflow.source, /if \(!\['\/claim', '\/assign', '\/unclaim', '\/status'\]\.includes\(cmd\)\) return;/);
});

test('welcome workflow documents its same-repository fork guard', () => {
  const workflow = workflows.find((entry) => entry.name === 'welcome.yml');
  assert.ok(workflow);
  assert.match(workflow.source, /Fork pull_request tokens are read-only/);
  assert.match(workflow.source, /github\.event\.pull_request\.head\.repo\.full_name == github\.repository/);
});

test('labeler shares the maintainer and COI helper', () => {
  const workflow = workflows.find((entry) => entry.name === 'labeler.yml');
  assert.ok(workflow);
  assert.match(workflow.source, /path: \$\{\{ runner\.temp \}\}\/pr-artifact/);
  assert.match(workflow.source, /require\('\.\/\.github\/scripts\/maintainer-helpers\.js'\)/);
  assert.match(workflow.source, /path\.join\(process\.env\.RUNNER_TEMP, 'pr-artifact', 'pr\.txt'\)/);
  assert.doesNotMatch(workflow.source, /readFileSync\('pr\.txt'/);
  assert.match(workflow.source, /loadCoiHandles\(\)/);
  assert.match(workflow.source, /isMaintainerOrCoi\(author, coiHandles/);
});

test('govulncheck does not request Go module caching without go.sum files', () => {
  const workflow = workflows.find((entry) => entry.name === 'security.yml');
  assert.ok(workflow);
  const govulncheckJob = jobsOf(workflow.source).find((job) => job.startsWith('  govulncheck:'));
  assert.ok(govulncheckJob);
  assert.match(govulncheckJob, /go-version-file: \.go-version\s+cache: false/);
});

test('gitleaks keeps default rules and narrowly allowlists the historical RFC test key by rule and line', () => {
  const config = fs.readFileSync(path.join(__dirname, '..', '..', '.gitleaks.toml'), 'utf8');
  assert.match(config, /\[extend\]\s+useDefault = true/);
  assert.match(config, /\[\[rules\]\]\s+id = "generic-api-key"/);
  assert.match(config, /\[\[rules\.allowlists\]\]/);
  assert.match(config, /condition = "AND"/);
  assert.match(config, /regexTarget = "line"/);
  assert.match(config, /scripts\/dev-local\\\.test\\\.mjs/);
  assert.match(config, /dGhlIHNhbXBsZSBub25jZQ==/);
});
