import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  FOOTER,
  extractLinkedIssue,
  hasBareOwnerMention,
  labelsFromIssue,
  labelsFromPrFiles,
  listTemplates,
  loadPlugins,
  loadTemplate,
  renderAutoTemplate,
  renderTemplate,
  selectAutoTemplate,
  shouldSkipActor,
} from '../.github/scripts/render-template.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

const EXPECTED_IDS = [
  'a-issue-triage',
  'auto-first-time-pr',
  'auto-new-issue',
  'auto-new-pr',
  'b-pr-review',
  'c-we-pushed',
  'd-issue-status',
  'e-quiet-7-days',
  'f-close',
];

test('all 9 locked templates exist with valid frontmatter, footer, and no bare owner @', () => {
  const templates = listTemplates();
  assert.deepEqual(
    templates.map((t) => t.id),
    EXPECTED_IDS,
  );

  for (const tpl of templates) {
    assert.ok(tpl.meta.id === tpl.id, `${tpl.id}: id matches filename`);
    assert.ok(['action', 'agent', 'bot'].includes(tpl.meta.who), `${tpl.id}: valid who`);
    assert.equal(typeof tpl.meta.needs_owner, 'boolean', `${tpl.id}: boolean needs_owner`);
    const whereList = Array.isArray(tpl.meta.where) ? tpl.meta.where : [tpl.meta.where];
    assert.ok(whereList.length > 0, `${tpl.id}: where non-empty`);
    for (const w of whereList) {
      assert.ok(['issue', 'pr'].includes(w), `${tpl.id}: valid where "${w}"`);
    }
    assert.ok(
      tpl.body.endsWith(`\n\n${FOOTER}`),
      `${tpl.id}: must end with blank line then footer`,
    );
    assert.equal(
      hasBareOwnerMention(tpl.body),
      false,
      `${tpl.id}: must never ping owner with bare @`,
    );
  }

  const firstTime = loadTemplate('auto-first-time-pr');
  assert.equal(firstTime.meta.who, 'action');
  assert.equal(firstTime.meta.needs_owner, false);

  const prReview = loadTemplate('b-pr-review');
  assert.equal(prReview.meta.needs_owner, true, 'b-pr-review requires owner gate before posting verdict');
});

test('every template asking the author to act says "please" or "kindly"', () => {
  const polite = /\b(please|kindly)\b/i;
  let checkedNextOrWaiting = 0;

  for (const tpl of listTemplates()) {
    for (const line of tpl.body.split('\n')) {
      if (/^\*\*(Next|Waiting on):\*\*/.test(line) && /@\{?author\}?|\byour\b/i.test(line)) {
        checkedNextOrWaiting += 1;
        assert.match(
          line,
          polite,
          `${tpl.id}: "${line}" asks the author to act and must say "please" or "kindly"`,
        );
      }
    }
  }

  assert.equal(checkedNextOrWaiting, 5, 'expected 5 Next/Waiting on lines asking the author to act (A–E)');

  const bugRendered = renderAutoTemplate('auto-new-issue', {
    author: 'demo-user',
    labels: ['bug', 'plugin:home-hero'],
    isBug: true,
    hasVersions: false,
  });
  assert.match(bugRendered, polite, 'auto-new-issue bug prompt must say "please" or "kindly"');
});

test('AUTO 1 (auto-new-issue) renders cleanly for bug, bug-with-versions, feature, and unlabelled', () => {
  const bugMissingVersions = renderAutoTemplate('auto-new-issue', {
    author: 'demo-user',
    labels: ['bug', 'plugin:home-hero'],
    isBug: true,
    hasVersions: false,
  });
  assert.equal(
    bugMissingVersions,
    `Thanks @demo-user. Labelled bug, plugin:home-hero. Lalit looks ASAP.\nPlease add your BB version + plugin version.\n\n${FOOTER}`,
  );
  assert.ok(!bugMissingVersions.includes('{'));
  assert.equal(hasBareOwnerMention(bugMissingVersions), false);

  const bugWithVersions = renderAutoTemplate('auto-new-issue', {
    author: 'demo-user',
    labels: ['bug', 'plugin:home-hero'],
    isBug: true,
    hasVersions: true,
  });
  assert.equal(
    bugWithVersions,
    `Thanks @demo-user. Labelled bug, plugin:home-hero. Lalit looks ASAP.\n\n${FOOTER}`,
  );

  const feature = renderAutoTemplate('auto-new-issue', {
    author: 'demo-user',
    labels: ['feature', 'plugin:composer-autocollapse'],
    isBug: false,
  });
  assert.equal(
    feature,
    `Thanks @demo-user. Labelled feature, plugin:composer-autocollapse. Lalit looks ASAP.\n\n${FOOTER}`,
  );

  const unlabelled = renderAutoTemplate('auto-new-issue', {
    author: 'demo-user',
    labels: [],
    isBug: false,
  });
  assert.equal(unlabelled, `Thanks @demo-user. Lalit looks ASAP.\n\n${FOOTER}`);
});

test('AUTO 2 (auto-new-pr) renders cleanly with and without linked issue or labels', () => {
  const full = renderAutoTemplate('auto-new-pr', {
    author: 'demo-user',
    issue: '26',
    labels: ['plugin:copilot-session-credits'],
  });
  assert.equal(
    full,
    `Thanks @demo-user. Linked #26. Labelled plugin:copilot-session-credits. CI running. Lalit reviews ASAP.\n\n${FOOTER}`,
  );
  assert.ok(!full.includes('{'));

  const noIssue = renderAutoTemplate('auto-new-pr', {
    author: 'demo-user',
    issue: null,
    labels: ['plugin:home-hero'],
  });
  assert.equal(
    noIssue,
    `Thanks @demo-user. Labelled plugin:home-hero. CI running. Lalit reviews ASAP.\n\n${FOOTER}`,
  );

  const noLabels = renderAutoTemplate('auto-new-pr', {
    author: 'demo-user',
    issue: '26',
    labels: [],
  });
  assert.equal(
    noLabels,
    `Thanks @demo-user. Linked #26. CI running. Lalit reviews ASAP.\n\n${FOOTER}`,
  );

  const neither = renderAutoTemplate('auto-new-pr', {
    author: 'demo-user',
    issue: null,
    labels: [],
  });
  assert.equal(neither, `Thanks @demo-user. CI running. Lalit reviews ASAP.\n\n${FOOTER}`);
});

test('AUTO 3 (auto-first-time-pr) renders verbatim locked text with no leftover placeholders', () => {
  const rendered = renderAutoTemplate('auto-first-time-pr', {
    author: 'demo-user',
  });
  assert.equal(
    rendered,
    `Welcome @demo-user, first PR here. CI may need Lalit's approval first. Lalit reviews ASAP.\n\n${FOOTER}`,
  );
  assert.ok(!rendered.includes('{'));
  assert.equal(hasBareOwnerMention(rendered), false);
});

test('every template renders via renderTemplate with footer present and never pings owner', () => {
  for (const tpl of listTemplates()) {
    const rendered = renderTemplate(tpl.id, {
      author: 'demo-user',
      labels: ['plugin:home-hero'],
      issue: '26',
      isBug: true,
      sha: 'abc1234',
      pr: '27',
      plugin: 'home-hero',
      x: '0.1.4',
    });
    assert.ok(rendered.endsWith(`\n\n${FOOTER}`), `${tpl.id}: footer preserved`);
    assert.equal(hasBareOwnerMention(rendered), false, `${tpl.id}: no bare owner @`);
    if (tpl.id.startsWith('auto-')) {
      assert.ok(!rendered.includes('{'), `${tpl.id}: no leftover {`);
      assert.ok(!rendered.includes('}'), `${tpl.id}: no leftover }`);
    }
  }

  assert.throws(() => renderAutoTemplate('auto-new-issue', { author: 'lalitjeevanrao' }));
  assert.throws(() => renderAutoTemplate('auto-new-issue', { author: 'Lalit' }));
});

test('selectAutoTemplate picks AUTO 1, AUTO 2, or AUTO 3 accurately', () => {
  assert.equal(selectAutoTemplate({ eventName: 'issues' }), 'auto-new-issue');
  assert.equal(
    selectAutoTemplate({ eventName: 'pull_request_target', authorAssociation: 'FIRST_TIME_CONTRIBUTOR' }),
    'auto-first-time-pr',
  );
  assert.equal(
    selectAutoTemplate({ eventName: 'pull_request_target', authorAssociation: 'FIRST_TIMER' }),
    'auto-first-time-pr',
  );
  assert.equal(
    selectAutoTemplate({ eventName: 'pull_request_target', authorAssociation: 'CONTRIBUTOR' }),
    'auto-new-pr',
  );
  assert.equal(
    selectAutoTemplate({ eventName: 'pull_request_target', authorAssociation: 'NONE' }),
    'auto-new-pr',
  );
});

test('shouldSkipActor skips bots and repo owner but allows external contributors', () => {
  assert.equal(shouldSkipActor({ login: 'dependabot[bot]', type: 'Bot', owner: 'lalitjeevanrao' }), true);
  assert.equal(shouldSkipActor({ login: 'github-actions[bot]', type: 'User', owner: 'lalitjeevanrao' }), true);
  assert.equal(shouldSkipActor({ login: 'lalitjeevanrao', type: 'User', owner: 'lalitjeevanrao' }), true);
  assert.equal(shouldSkipActor({ login: 'LalitJeevanRao', type: 'User', owner: 'lalitjeevanrao' }), true);
  assert.equal(shouldSkipActor({ login: 'demo-user', type: 'User', owner: 'lalitjeevanrao' }), false);
});

test('extractLinkedIssue handles closing keywords, bare refs, comments, and blank PR template', () => {
  assert.equal(extractLinkedIssue('Closes #26'), '26');
  assert.equal(extractLinkedIssue('See #10\nFixes #26'), '26');
  assert.equal(extractLinkedIssue('Related to (#42) in docs'), '42');
  assert.equal(extractLinkedIssue('<!-- Closes #99 -->\nCloses #\n'), null);
  assert.equal(extractLinkedIssue('```\nCloses #88\n```\nNo issue yet'), null);
  assert.equal(extractLinkedIssue(''), null);

  const prTemplate = readFileSync(join(ROOT, '.github/pull_request_template.md'), 'utf8');
  assert.equal(extractLinkedIssue(prTemplate), null, 'unfilled PR template must not falsely match an issue');
});

test('labelsFromPrFiles maps changed package paths to plugin labels', () => {
  assert.deepEqual(
    labelsFromPrFiles([
      { filename: 'packages/bb-plugin-home-hero/src/index.ts' },
      { filename: 'packages/bb-plugin-home-hero/README.md' },
      { filename: 'packages/bb-plugin-copilot-session-credits/collector/extension.ts' },
      { filename: 'README.md' },
    ]),
    ['plugin:copilot-session-credits', 'plugin:home-hero'],
  );
  assert.deepEqual(labelsFromPrFiles(['CONTRIBUTING.md', '.github/labels.json']), []);
});

test('labelsFromIssue parses issue forms and detects missing versions', () => {
  const bugFormBody = [
    '### Plugin',
    '',
    'home-hero',
    '',
    '### BB version',
    '',
    '0.49.0',
    '',
    '### Plugin version',
    '',
    'home-hero/v0.1.3',
    '',
    '### Steps to reproduce',
    '',
    '1. Open BB',
  ].join('\n');

  assert.deepEqual(labelsFromIssue({ body: bugFormBody, existingLabels: [{ name: 'bug' }] }), {
    labels: ['bug', 'plugin:home-hero'],
    isBug: true,
    hasVersions: true,
  });

  const bugMissingVersionBody = [
    '### Plugin',
    '',
    'composer-autocollapse',
    '',
    '### BB version',
    '',
    '_No response_',
  ].join('\n');

  assert.deepEqual(labelsFromIssue({ body: bugMissingVersionBody, existingLabels: ['bug'] }), {
    labels: ['bug', 'plugin:composer-autocollapse'],
    isBug: true,
    hasVersions: false,
  });

  const featureBody = [
    '### Plugin',
    '',
    'copilot-session-credits',
    '',
    '### Problem',
    '',
    'Hard to see quota reset.',
    '',
    '### Proposal',
    '',
    'Show tooltip.',
  ].join('\n');

  assert.deepEqual(labelsFromIssue({ body: featureBody, existingLabels: [] }), {
    labels: ['feature', 'plugin:copilot-session-credits'],
    isBug: false,
    hasVersions: false,
  });
});

test('labels.json defines core labels and every plugin from .bb/plugins.json', () => {
  const labels = JSON.parse(readFileSync(join(ROOT, '.github/labels.json'), 'utf8'));
  const names = new Set(labels.map((l) => l.name));
  for (const required of ['bug', 'feature', 'p1', 'p2', 'p3']) {
    assert.ok(names.has(required), `missing required label: ${required}`);
  }
  for (const plugin of loadPlugins()) {
    assert.ok(names.has(`plugin:${plugin.name}`), `missing plugin label: plugin:${plugin.name}`);
  }
  for (const entry of labels) {
    assert.match(entry.color, /^[0-9a-fA-F]{6}$/, `${entry.name}: valid 6-hex color`);
    assert.ok(entry.description && entry.description.length > 0, `${entry.name}: non-empty description`);
  }
});

test('welcome.yml pins all actions by full SHA, uses no secrets, and never checks out PR head', () => {
  const workflow = readFileSync(join(ROOT, '.github/workflows/welcome.yml'), 'utf8');
  const usesMatches = [...workflow.matchAll(/uses:\s*([^\s#]+)/g)].map((m) => m[1]);
  assert.ok(usesMatches.length >= 2, 'welcome.yml uses checkout and github-script');
  for (const ref of usesMatches) {
    assert.match(ref, /@[0-9a-f]{40}$/, `action must be pinned to 40-char commit SHA: ${ref}`);
  }
  assert.ok(!workflow.includes('secrets.'), 'welcome.yml must not reference secrets');
  assert.ok(!workflow.includes('pull_request.head'), 'welcome.yml must never reference PR head ref');
  assert.match(workflow, /contents:\s*read/);
  assert.match(workflow, /issues:\s*write/);
  assert.match(workflow, /pull-requests:\s*read/);

  const commentIdx = workflow.indexOf('issues.createComment');
  const labelsIdx = workflow.indexOf('issues.addLabels');
  assert.ok(commentIdx > -1 && labelsIdx > -1, 'welcome.yml posts comment and adds labels');
  assert.ok(commentIdx < labelsIdx, 'welcome comment is posted before addLabels');
  assert.match(
    workflow,
    /try\s*\{[\s\S]*?issues\.addLabels[\s\S]*?\}\s*catch[\s\S]*?core\.warning/,
    'addLabels is wrapped in try/catch with a warning so label failures never block welcome',
  );
});
