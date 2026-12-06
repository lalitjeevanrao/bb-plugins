import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { FOOTER, hasBareOwnerMention, renderTemplate } from '../.github/scripts/render-template.mjs';
import {
  DEFAULT_OWNER,
  LABEL_NEEDS_OWNER,
  LABEL_WAITING_ON_AUTHOR,
  QUIET_MS,
  TEMPLATE_ID,
  WAITING_ON_AUTHOR,
  WAITING_ON_PLACEHOLDER,
  determineWaitingOn,
  evaluateItem,
  hasAuthorAnsweredAfterOwner,
  hasRecentQuietComment,
  isDryRun,
  isQuietCheckComment,
  pickQuiet,
  renderQuietComment,
  runQuietCheck,
  shouldSwapWaitingLabel,
} from '../.github/scripts/quiet-check.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const NOW = Date.parse('2026-12-15T07:00:00Z');
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

function isoBefore(ms) {
  return new Date(NOW - ms).toISOString();
}

function makeIssue(overrides = {}) {
  return {
    number: 101,
    state: 'open',
    user: { login: 'demo-user', type: 'User' },
    created_at: isoBefore(10 * DAY_MS),
    comments: [],
    ...overrides,
  };
}

function makePr(overrides = {}) {
  return {
    number: 202,
    state: 'open',
    pull_request: { url: 'https://api.github.com/repos/lalitjeevanrao/bb-plugins/pulls/202' },
    user: { login: 'demo-user', type: 'User' },
    created_at: isoBefore(10 * DAY_MS),
    comments: [],
    reviews: [],
    reviewComments: [],
    commits: [],
    checkRuns: [],
    combinedStatus: null,
    ...overrides,
  };
}

test('6 days 23 hours quiet does not post (created_at, comment, review, or commit)', () => {
  const almostSevenDays = 6 * DAY_MS + 23 * HOUR_MS;

  const freshIssue = makeIssue({ created_at: isoBefore(almostSevenDays) });
  assert.deepEqual(pickQuiet([freshIssue], NOW), []);
  assert.equal(evaluateItem(freshIssue, NOW).reason, 'active-within-window');

  const commentedIssue = makeIssue({
    created_at: isoBefore(14 * DAY_MS),
    comments: [{ created_at: isoBefore(almostSevenDays), body: 'Any update?' }],
  });
  assert.deepEqual(pickQuiet([commentedIssue], NOW), []);

  const reviewedPr = makePr({
    created_at: isoBefore(14 * DAY_MS),
    comments: [{ created_at: isoBefore(10 * DAY_MS), body: 'Opened' }],
    reviews: [{ user: { login: 'demo-reviewer' }, state: 'COMMENTED', submitted_at: isoBefore(almostSevenDays) }],
  });
  assert.deepEqual(pickQuiet([reviewedPr], NOW), []);

  const committedPr = makePr({
    created_at: isoBefore(14 * DAY_MS),
    commits: [{ commit: { committer: { date: isoBefore(almostSevenDays) } } }],
  });
  assert.deepEqual(pickQuiet([committedPr], NOW), []);
});

test('exactly 7 full days quiet posts for issues and PRs', () => {
  assert.equal(QUIET_MS, 7 * DAY_MS);

  const exactIssue = makeIssue({
    number: 31,
    created_at: isoBefore(7 * DAY_MS),
  });
  const pickedIssue = pickQuiet([exactIssue], NOW);
  assert.equal(pickedIssue.length, 1);
  assert.equal(pickedIssue[0].number, 31);
  assert.equal(pickedIssue[0].author, 'demo-user');
  assert.equal(pickedIssue[0].waitingOn, 'review');

  const exactCommentIssue = makeIssue({
    number: 32,
    created_at: isoBefore(20 * DAY_MS),
    comments: [{ created_at: isoBefore(7 * DAY_MS), body: 'Thanks, looking into it.' }],
  });
  assert.equal(pickQuiet([exactCommentIssue], NOW).length, 1);

  const exactReviewPr = makePr({
    number: 33,
    created_at: isoBefore(20 * DAY_MS),
    reviews: [{ user: { login: DEFAULT_OWNER }, state: 'COMMENTED', submitted_at: isoBefore(7 * DAY_MS) }],
  });
  assert.equal(pickQuiet([exactReviewPr], NOW).length, 1);
});

test('owner, bot, and closed items are skipped', () => {
  const items = [
    makeIssue({ number: 1, user: { login: DEFAULT_OWNER, type: 'User' } }),
    makeIssue({ number: 2, user: { login: 'LalitJeevanRao', type: 'User' } }),
    makeIssue({ number: 3, user: { login: 'dependabot[bot]', type: 'Bot' } }),
    makePr({ number: 4, user: { login: 'github-actions[bot]', type: 'User' } }),
    makePr({ number: 5, user: { login: 'ci-helper', type: 'Bot' } }),
    makeIssue({ number: 6, state: 'closed' }),
  ];

  assert.deepEqual(pickQuiet(items, NOW), []);
  assert.equal(evaluateItem(items[0], NOW).reason, 'skipped-actor');
  assert.equal(evaluateItem(items[2], NOW).reason, 'skipped-actor');
  assert.equal(evaluateItem(items[5], NOW).reason, 'closed');
});

test('recent E comment is explicitly detected and skipped; E repeats after 7 full quiet days', () => {
  const eCommentBody = renderQuietComment({ author: 'demo-user', waitingOn: 'review' });
  assert.equal(isQuietCheckComment(eCommentBody), true);
  assert.equal(isQuietCheckComment(`Update @demo-user: not forgotten. Thanks for your patience.\n\n**Waiting on:** review.`), false);
  assert.equal(isQuietCheckComment(`Thanks @demo-user. Lalit looks ASAP.\n\n${FOOTER}`), false);
  assert.equal(isQuietCheckComment(`Update @: not forgotten. Thanks for your patience.\n\n${FOOTER}`), false);

  const recentE = makeIssue({
    number: 41,
    created_at: isoBefore(20 * DAY_MS),
    comments: [{ created_at: isoBefore(6 * DAY_MS + 23 * HOUR_MS), body: eCommentBody }],
  });
  const recentDecision = evaluateItem(recentE, NOW);
  assert.equal(recentDecision.post, false);
  assert.equal(recentDecision.reason, 'recent-quiet-comment');
  assert.deepEqual(pickQuiet([recentE], NOW), []);
  assert.equal(hasRecentQuietComment(recentE.comments, NOW), true);

  const oldE = makeIssue({
    number: 42,
    created_at: isoBefore(20 * DAY_MS),
    comments: [{ created_at: isoBefore(7 * DAY_MS), body: eCommentBody }],
  });
  assert.equal(hasRecentQuietComment(oldE.comments, NOW), false);
  const oldPicked = pickQuiet([oldE], NOW);
  assert.equal(oldPicked.length, 1);
  assert.equal(oldPicked[0].number, 42);
});

test('draft text equals rendered E template exactly and selects waiting-on accurately', () => {
  const issue = makeIssue({ number: 51 });
  const [issueDraft] = pickQuiet([issue], NOW);
  const expectedReview = renderTemplate(TEMPLATE_ID, {
    author: 'demo-user',
    [WAITING_ON_PLACEHOLDER]: 'review',
  });
  assert.equal(issueDraft.body, expectedReview);
  assert.equal(
    issueDraft.body,
    `Update @demo-user: not forgotten. Thanks for your patience.\n\n**Waiting on:** review.\n\n${FOOTER}`,
  );
  assert.ok(!issueDraft.body.includes('{') && !issueDraft.body.includes('}'));
  assert.equal(hasBareOwnerMention(issueDraft.body), false);

  const prNoOwnerReview = makePr({
    number: 52,
    reviews: [],
    checkRuns: [{ status: 'completed', conclusion: 'failure' }],
  });
  assert.equal(determineWaitingOn(prNoOwnerReview), 'review');

  const prFailingCheck = makePr({
    number: 53,
    reviews: [{ user: { login: DEFAULT_OWNER }, state: 'CHANGES_REQUESTED', submitted_at: isoBefore(9 * DAY_MS) }],
    comments: [{ user: { login: 'demo-user', type: 'User' }, created_at: isoBefore(8 * DAY_MS), body: 'Updated branch' }],
    checkRuns: [{ status: 'completed', conclusion: 'failure' }],
  });
  const [ciDraft] = pickQuiet([prFailingCheck], NOW);
  const expectedCi = renderTemplate(TEMPLATE_ID, {
    author: 'demo-user',
    [WAITING_ON_PLACEHOLDER]: 'CI',
  });
  assert.equal(ciDraft.waitingOn, 'CI');
  assert.equal(ciDraft.body, expectedCi);
  assert.equal(
    ciDraft.body,
    `Update @demo-user: not forgotten. Thanks for your patience.\n\n**Waiting on:** CI.\n\n${FOOTER}`,
  );

  const prPendingCheck = makePr({
    reviews: [{ user: { login: DEFAULT_OWNER }, state: 'COMMENTED', submitted_at: isoBefore(9 * DAY_MS) }],
    comments: [{ user: { login: 'demo-user', type: 'User' }, created_at: isoBefore(8 * DAY_MS), body: 'Pushed fix' }],
    checkRuns: [{ status: 'in_progress', conclusion: null }],
  });
  assert.equal(determineWaitingOn(prPendingCheck), 'CI');

  const prEmptyLegacyStatus = makePr({
    reviews: [{ user: { login: DEFAULT_OWNER }, state: 'COMMENTED', submitted_at: isoBefore(9 * DAY_MS) }],
    comments: [{ user: { login: 'demo-user', type: 'User' }, created_at: isoBefore(8 * DAY_MS), body: 'Ready again' }],
    checkRuns: [{ status: 'completed', conclusion: 'success' }],
    combinedStatus: { state: 'pending', total_count: 0, statuses: [] },
  });
  assert.equal(determineWaitingOn(prEmptyLegacyStatus), 'review');

  const prFailingLegacyStatus = makePr({
    reviews: [{ user: { login: DEFAULT_OWNER }, state: 'COMMENTED', submitted_at: isoBefore(9 * DAY_MS) }],
    comments: [{ user: { login: 'demo-user', type: 'User' }, created_at: isoBefore(8 * DAY_MS), body: 'Retrying' }],
    combinedStatus: { state: 'failure', total_count: 1, statuses: [{ state: 'failure' }] },
  });
  assert.equal(determineWaitingOn(prFailingLegacyStatus), 'CI');
});

test('owner spoke last uses "your 👍, please" and author spoke last uses "review" (issue + PR, ignoring E and bot comments)', () => {
  const oldEBody = renderQuietComment({ author: 'demo-user', waitingOn: WAITING_ON_AUTHOR });

  // Issue: owner spoke last (even with later bot + old E comment) -> "your 👍, please".
  const issueOwnerLast = makeIssue({
    number: 61,
    created_at: isoBefore(20 * DAY_MS),
    comments: [
      { user: { login: DEFAULT_OWNER, type: 'User' }, created_at: isoBefore(15 * DAY_MS), body: 'Does this design work for you?' },
      { user: { login: 'github-actions[bot]', type: 'Bot' }, created_at: isoBefore(14 * DAY_MS), body: 'Automated note' },
      { user: { login: 'helper-human', type: 'User' }, created_at: isoBefore(8 * DAY_MS), body: oldEBody },
    ],
  });
  const [issueOwnerDraft] = pickQuiet([issueOwnerLast], NOW);
  assert.equal(issueOwnerDraft.waitingOn, WAITING_ON_AUTHOR);
  assert.equal(
    issueOwnerDraft.body,
    `Update @demo-user: not forgotten. Thanks for your patience.\n\n**Waiting on:** your 👍, please.\n\n${FOOTER}`,
  );

  // Issue: owner commented, then author replied last -> "review".
  const issueAuthorLast = makeIssue({
    number: 62,
    created_at: isoBefore(20 * DAY_MS),
    comments: [
      { user: { login: DEFAULT_OWNER, type: 'User' }, created_at: isoBefore(15 * DAY_MS), body: 'Can you share steps?' },
      { user: { login: 'demo-user', type: 'User' }, created_at: isoBefore(10 * DAY_MS), body: 'Added steps above.' },
      { user: { login: 'github-actions[bot]', type: 'Bot' }, created_at: isoBefore(8 * DAY_MS), body: oldEBody },
    ],
  });
  const [issueAuthorDraft] = pickQuiet([issueAuthorLast], NOW);
  assert.equal(issueAuthorDraft.waitingOn, 'review');

  // PR: owner reviewed last (even with later bot + old E comment) -> "your 👍, please".
  const prOwnerReviewedLast = makePr({
    number: 63,
    created_at: isoBefore(20 * DAY_MS),
    reviews: [{ user: { login: DEFAULT_OWNER, type: 'User' }, state: 'CHANGES_REQUESTED', submitted_at: isoBefore(14 * DAY_MS) }],
    comments: [
      { user: { login: 'github-actions[bot]', type: 'Bot' }, created_at: isoBefore(8 * DAY_MS), body: oldEBody },
    ],
    checkRuns: [{ status: 'completed', conclusion: 'failure' }],
  });
  const [prOwnerDraft] = pickQuiet([prOwnerReviewedLast], NOW);
  assert.equal(prOwnerDraft.waitingOn, WAITING_ON_AUTHOR);
  assert.equal(
    prOwnerDraft.body,
    `Update @demo-user: not forgotten. Thanks for your patience.\n\n**Waiting on:** your 👍, please.\n\n${FOOTER}`,
  );

  // PR: owner left latest inline review comment -> "your 👍, please".
  const prOwnerInlineLast = makePr({
    number: 64,
    created_at: isoBefore(20 * DAY_MS),
    reviewComments: [
      { user: { login: DEFAULT_OWNER, type: 'User' }, created_at: isoBefore(10 * DAY_MS), body: 'Could you rename this?' },
    ],
  });
  assert.equal(determineWaitingOn(prOwnerInlineLast), WAITING_ON_AUTHOR);

  // PR: owner reviewed, then author replied inline last -> "review".
  const prAuthorInlineLast = makePr({
    number: 65,
    created_at: isoBefore(20 * DAY_MS),
    reviews: [{ user: { login: DEFAULT_OWNER, type: 'User' }, state: 'COMMENTED', submitted_at: isoBefore(12 * DAY_MS) }],
    reviewComments: [
      { user: { login: 'demo-user', type: 'User' }, created_at: isoBefore(9 * DAY_MS), body: 'Renamed as suggested.' },
    ],
    checkRuns: [{ status: 'completed', conclusion: 'success' }],
  });
  const [prAuthorDraft] = pickQuiet([prAuthorInlineLast], NOW);
  assert.equal(prAuthorDraft.waitingOn, 'review');
});

test('old PR with a 1-hour-old inline review-thread reply gets no E', async () => {
  const inlineReplyPr = makePr({
    number: 66,
    created_at: isoBefore(20 * DAY_MS),
    reviews: [{ user: { login: DEFAULT_OWNER, type: 'User' }, state: 'COMMENTED', submitted_at: isoBefore(15 * DAY_MS) }],
    reviewComments: [
      { user: { login: 'demo-user', type: 'User' }, created_at: isoBefore(HOUR_MS), body: 'Replying inline now.' },
    ],
  });
  assert.deepEqual(pickQuiet([inlineReplyPr], NOW), []);
  assert.equal(evaluateItem(inlineReplyPr, NOW).reason, 'active-within-window');

  let reviewCommentsFetchedFor = null;
  const createdComments = [];
  const fakeGithub = {
    paginate: async (fn, params) => fn(params),
    rest: {
      issues: {
        listForRepo: async () => [makePr({ number: 67, created_at: isoBefore(20 * DAY_MS) })],
        listComments: async () => [],
        createComment: async (params) => {
          createdComments.push(params);
        },
      },
      pulls: {
        list: async () => [{ number: 67, head: { sha: 'deadbeef' } }],
        listReviews: async () => [],
        listReviewComments: async (params) => {
          reviewCommentsFetchedFor = params.pull_number;
          return [{ user: { login: 'demo-user', type: 'User' }, created_at: isoBefore(HOUR_MS), body: 'Inline reply' }];
        },
        listCommits: async () => [],
      },
    },
  };

  const result = await runQuietCheck({
    github: fakeGithub,
    owner: DEFAULT_OWNER,
    repo: 'bb-plugins',
    dryRun: false,
    now: NOW,
    logger: { info() {}, error() {} },
  });
  assert.equal(reviewCommentsFetchedFor, 67, 'runQuietCheck must paginate pulls.listReviewComments for open PRs');
  assert.equal(result.candidates.length, 0);
  assert.equal(createdComments.length, 0);
});

test('reactions on owner comments count as activity and author turn; owner/bot reactions are ignored', async () => {
  // 1. Owner asked 8 days ago + author 👍 reaction 2 days ago -> no E.
  const recentReactionPr = makePr({
    number: 80,
    created_at: isoBefore(12 * DAY_MS),
    comments: [
      { id: 500, user: { login: DEFAULT_OWNER, type: 'User' }, created_at: isoBefore(8 * DAY_MS), body: 'Can we push this small fix? Your 👍, please.' },
    ],
    reactions: [
      { user: { login: 'demo-user', type: 'User' }, content: '+1', created_at: isoBefore(2 * DAY_MS) },
    ],
  });
  assert.deepEqual(pickQuiet([recentReactionPr], NOW), []);
  assert.equal(evaluateItem(recentReactionPr, NOW).reason, 'active-within-window');

  // 2. Owner asked 8 days ago + author 👍 reaction 7+ days ago and nothing since -> E with "review".
  const oldReactionPr = makePr({
    number: 81,
    created_at: isoBefore(12 * DAY_MS),
    comments: [
      { id: 501, user: { login: DEFAULT_OWNER, type: 'User' }, created_at: isoBefore(8 * DAY_MS), body: 'Does this look good? Your 👍, please.' },
    ],
    reactions: [
      { user: { login: 'demo-user', type: 'User' }, content: '+1', created_at: isoBefore(7 * DAY_MS) },
    ],
  });
  const [oldReactionDraft] = pickQuiet([oldReactionPr], NOW);
  assert.equal(oldReactionDraft.number, 81);
  assert.equal(oldReactionDraft.waitingOn, 'review');
  assert.equal(
    oldReactionDraft.body,
    `Update @demo-user: not forgotten. Thanks for your patience.\n\n**Waiting on:** review.\n\n${FOOTER}`,
  );

  // 3. Reaction by owner or bot is ignored (does not reset quiet clock or flip turn).
  const ownerAndBotReactionsPr = makePr({
    number: 82,
    created_at: isoBefore(12 * DAY_MS),
    comments: [
      { id: 502, user: { login: DEFAULT_OWNER, type: 'User' }, created_at: isoBefore(8 * DAY_MS), body: 'Waiting for your OK.' },
    ],
    reactions: [
      { user: { login: DEFAULT_OWNER, type: 'User' }, content: '+1', created_at: isoBefore(DAY_MS) },
      { user: { login: 'github-actions[bot]', type: 'Bot' }, content: '+1', created_at: isoBefore(HOUR_MS) },
    ],
  });
  const [ignoredReactionDraft] = pickQuiet([ownerAndBotReactionsPr], NOW);
  assert.equal(ignoredReactionDraft.number, 82);
  assert.equal(ignoredReactionDraft.waitingOn, WAITING_ON_AUTHOR);

  // 4. End-to-end runQuietCheck paginates reactions.listForIssueComment on owner comments only.
  const fetchedCommentIds = [];
  const createdComments = [];
  const fakeGithub = {
    paginate: async (fn, params) => fn(params),
    rest: {
      issues: {
        listForRepo: async () => [makePr({ number: 83, created_at: isoBefore(12 * DAY_MS) })],
        listComments: async () => [
          { id: 601, user: { login: 'demo-user', type: 'User' }, created_at: isoBefore(11 * DAY_MS), body: 'Opened PR' },
          { id: 602, user: { login: DEFAULT_OWNER, type: 'User' }, created_at: isoBefore(8 * DAY_MS), body: 'OK to push?' },
        ],
        createComment: async (params) => {
          createdComments.push(params);
        },
      },
      pulls: {
        list: async () => [{ number: 83, head: { sha: 'cafebabe' } }],
        listReviews: async () => [],
        listReviewComments: async () => [],
        listCommits: async () => [],
      },
      reactions: {
        listForIssueComment: async (params) => {
          fetchedCommentIds.push(params.comment_id);
          return [{ user: { login: 'demo-user', type: 'User' }, content: '+1', created_at: isoBefore(2 * DAY_MS) }];
        },
      },
    },
  };

  const result = await runQuietCheck({
    github: fakeGithub,
    owner: DEFAULT_OWNER,
    repo: 'bb-plugins',
    dryRun: false,
    now: NOW,
    logger: { info() {}, error() {} },
  });
  assert.deepEqual(fetchedCommentIds, [602], 'must fetch reactions for owner comments only');
  assert.equal(result.candidates.length, 0, 'recent author reaction must suppress E');
  assert.equal(createdComments.length, 0);
});

test('labels.json defines waiting-on-author and needs-owner', () => {
  const labels = JSON.parse(readFileSync(join(ROOT, '.github/labels.json'), 'utf8'));
  const byName = new Map(labels.map((l) => [l.name, l]));
  for (const name of [LABEL_WAITING_ON_AUTHOR, LABEL_NEEDS_OWNER]) {
    const entry = byName.get(name);
    assert.ok(entry, `missing label ${name} in .github/labels.json`);
    assert.match(entry.color, /^[0-9a-fA-F]{6}$/, `${name}: valid hex color`);
    assert.ok(entry.description && entry.description.length > 0, `${name}: non-empty description`);
  }
});

test('explicit waiting-on-author and needs-owner label branches drive waiting-on and swaps', () => {
  const baseOwnerComment = {
    id: 900,
    user: { login: DEFAULT_OWNER, type: 'User' },
    created_at: isoBefore(9 * DAY_MS),
    body: 'Could you confirm this approach?',
  };

  // 1. waiting-on-author without author answer -> no swap, waiting on "your 👍, please".
  const waitingNoReply = makeIssue({
    number: 90,
    labels: [{ name: LABEL_WAITING_ON_AUTHOR }],
    comments: [baseOwnerComment],
  });
  assert.equal(shouldSwapWaitingLabel(waitingNoReply), false);
  assert.equal(determineWaitingOn(waitingNoReply), WAITING_ON_AUTHOR);

  // 2a. waiting-on-author + author comment -> swap to needs-owner, waiting on "review".
  const waitingAuthorComment = makeIssue({
    number: 91,
    labels: [{ name: LABEL_WAITING_ON_AUTHOR }],
    comments: [
      baseOwnerComment,
      { id: 901, user: { login: 'demo-user', type: 'User' }, created_at: isoBefore(8 * DAY_MS), body: 'Looks good.' },
    ],
  });
  assert.equal(shouldSwapWaitingLabel(waitingAuthorComment), true);
  assert.equal(determineWaitingOn(waitingAuthorComment), 'review');

  // 2b. waiting-on-author + author inline reply -> swap, waiting on "review".
  const waitingInlineReply = makePr({
    number: 92,
    labels: [{ name: LABEL_WAITING_ON_AUTHOR }],
    comments: [baseOwnerComment],
    reviewComments: [
      { id: 902, user: { login: 'demo-user', type: 'User' }, created_at: isoBefore(8 * DAY_MS), body: 'Done.' },
    ],
  });
  assert.equal(shouldSwapWaitingLabel(waitingInlineReply), true);
  assert.equal(determineWaitingOn(waitingInlineReply), 'review');

  // 2c. waiting-on-author + author review -> swap, waiting on "review".
  const waitingAuthorReview = makePr({
    number: 93,
    labels: [{ name: LABEL_WAITING_ON_AUTHOR }],
    comments: [baseOwnerComment],
    reviews: [
      { id: 903, user: { login: 'demo-user', type: 'User' }, state: 'COMMENTED', submitted_at: isoBefore(8 * DAY_MS) },
    ],
  });
  assert.equal(shouldSwapWaitingLabel(waitingAuthorReview), true);
  assert.equal(determineWaitingOn(waitingAuthorReview), 'review');

  // 2d. waiting-on-author + PR commit pushed by author -> swap, never "your 👍, please" (CI when owner reviewed + red checks).
  const waitingAuthorCommit = makePr({
    number: 94,
    labels: [{ name: LABEL_WAITING_ON_AUTHOR }],
    reviews: [{ id: 904, user: { login: DEFAULT_OWNER, type: 'User' }, state: 'CHANGES_REQUESTED', submitted_at: isoBefore(9 * DAY_MS) }],
    commits: [{ author: { login: 'demo-user', type: 'User' }, commit: { committer: { date: isoBefore(8 * DAY_MS) } } }],
    checkRuns: [{ status: 'completed', conclusion: 'failure' }],
  });
  assert.equal(shouldSwapWaitingLabel(waitingAuthorCommit), true);
  assert.equal(determineWaitingOn(waitingAuthorCommit), 'CI');

  // Owner commit on waiting-on-author PR must NOT trigger swap.
  const waitingOwnerCommit = makePr({
    number: 95,
    labels: [{ name: LABEL_WAITING_ON_AUTHOR }],
    comments: [baseOwnerComment],
    commits: [{ author: { login: DEFAULT_OWNER, type: 'User' }, commit: { committer: { date: isoBefore(8 * DAY_MS) } } }],
  });
  assert.equal(shouldSwapWaitingLabel(waitingOwnerCommit), false);
  assert.equal(determineWaitingOn(waitingOwnerCommit), WAITING_ON_AUTHOR);

  // 2e. waiting-on-author + non-owner 👍 reaction on latest owner comment -> swap, waiting on "review".
  const waitingThumbsUp = makeIssue({
    number: 96,
    labels: [{ name: LABEL_WAITING_ON_AUTHOR }],
    comments: [baseOwnerComment],
    reactions: [
      { comment_id: 900, user: { login: 'demo-user', type: 'User' }, content: '+1', created_at: isoBefore(8 * DAY_MS) },
    ],
  });
  assert.equal(shouldSwapWaitingLabel(waitingThumbsUp), true);
  assert.equal(determineWaitingOn(waitingThumbsUp), 'review');

  // Non-👍 reaction or reaction on an older comment must NOT trigger swap.
  const waitingEyesOnly = makeIssue({
    number: 97,
    labels: [{ name: LABEL_WAITING_ON_AUTHOR }],
    comments: [
      { id: 899, user: { login: DEFAULT_OWNER, type: 'User' }, created_at: isoBefore(10 * DAY_MS), body: 'Earlier ask' },
      baseOwnerComment,
    ],
    reactions: [
      { comment_id: 900, user: { login: 'demo-user', type: 'User' }, content: 'eyes', created_at: isoBefore(8 * DAY_MS) },
      { comment_id: 899, user: { login: 'demo-user', type: 'User' }, content: '+1', created_at: isoBefore(8 * DAY_MS) },
    ],
  });
  assert.equal(hasAuthorAnsweredAfterOwner(waitingEyesOnly), false);
  assert.equal(shouldSwapWaitingLabel(waitingEyesOnly), false);

  // 3. needs-owner label -> always "review" / "CI", never "your 👍, please" even if owner spoke last.
  const needsOwnerIssue = makeIssue({
    number: 98,
    labels: [{ name: LABEL_NEEDS_OWNER }],
    comments: [baseOwnerComment],
  });
  assert.equal(determineWaitingOn(needsOwnerIssue), 'review');

  const needsOwnerCiPr = makePr({
    number: 99,
    labels: [{ name: LABEL_NEEDS_OWNER }],
    reviews: [{ id: 909, user: { login: DEFAULT_OWNER, type: 'User' }, state: 'COMMENTED', submitted_at: isoBefore(9 * DAY_MS) }],
    checkRuns: [{ status: 'completed', conclusion: 'failure' }],
  });
  assert.equal(determineWaitingOn(needsOwnerCiPr), 'CI');
});

test('runQuietCheck swaps waiting-on-author -> needs-owner and only warns on label API failure', async () => {
  const item = makeIssue({
    number: 110,
    created_at: isoBefore(12 * DAY_MS),
    labels: [{ name: LABEL_WAITING_ON_AUTHOR }],
  });

  function makeGithub({ failAdd = false, failRemove = false } = {}) {
    const added = [];
    const removed = [];
    const comments = [];
    return {
      added,
      removed,
      comments,
      paginate: async (fn, params) => fn(params),
      rest: {
        issues: {
          listForRepo: async () => [item],
          listComments: async () => [
            { id: 700, user: { login: DEFAULT_OWNER, type: 'User' }, created_at: isoBefore(9 * DAY_MS), body: 'Your OK?' },
            { id: 701, user: { login: 'demo-user', type: 'User' }, created_at: isoBefore(8 * DAY_MS), body: 'Yes!' },
          ],
          addLabels: async (params) => {
            if (failAdd) throw new Error('label add 403');
            added.push(params);
          },
          removeLabel: async (params) => {
            if (failRemove) throw new Error('label remove 404');
            removed.push(params);
          },
          createComment: async (params) => {
            comments.push(params);
          },
        },
        pulls: { list: async () => [], listReviews: async () => [], listReviewComments: async () => [], listCommits: async () => [] },
        reactions: { listForIssueComment: async () => [] },
      },
    };
  }

  // Dry run logs planned swap without calling label APIs.
  const dryGh = makeGithub();
  const dryRes = await runQuietCheck({
    github: dryGh,
    owner: DEFAULT_OWNER,
    repo: 'bb-plugins',
    dryRun: true,
    now: NOW,
    logger: { info() {}, warning() {}, error() {} },
  });
  assert.deepEqual(dryRes.plannedLabelSwaps, [110]);
  assert.equal(dryGh.added.length, 0);
  assert.equal(dryGh.removed.length, 0);

  // Live run swaps waiting-on-author -> needs-owner and posts E with "review".
  const liveGh = makeGithub();
  const liveRes = await runQuietCheck({
    github: liveGh,
    owner: DEFAULT_OWNER,
    repo: 'bb-plugins',
    dryRun: false,
    now: NOW,
    logger: { info() {}, warning() {}, error() {} },
  });
  assert.deepEqual(liveRes.swappedLabels, [110]);
  assert.deepEqual(liveGh.added[0].labels, [LABEL_NEEDS_OWNER]);
  assert.equal(liveGh.removed[0].name, LABEL_WAITING_ON_AUTHOR);
  assert.equal(liveGh.comments.length, 1);
  assert.ok(liveGh.comments[0].body.includes('**Waiting on:** review.'));

  // Finding #2: failed addLabels must NOT remove waiting-on-author (preserves status for retry), warns only.
  const addWarnings = [];
  const addFailGh = makeGithub({ failAdd: true });
  const addFailRes = await runQuietCheck({
    github: addFailGh,
    owner: DEFAULT_OWNER,
    repo: 'bb-plugins',
    dryRun: false,
    now: NOW,
    logger: { info() {}, warning: (m) => addWarnings.push(m), error() {} },
  });
  assert.equal(addWarnings.length, 1, 'addLabels failure should warn');
  assert.equal(addFailGh.removed.length, 0, 'removeLabel must not run when addLabels failed');
  assert.equal(addFailRes.swappedLabels.length, 0);
  assert.equal(addFailRes.posted.length, 1, 'label failure must not block quiet comment');

  // If addLabels succeeds and removeLabel fails, warn only and still post E.
  const removeWarnings = [];
  const removeFailGh = makeGithub({ failRemove: true });
  const removeFailRes = await runQuietCheck({
    github: removeFailGh,
    owner: DEFAULT_OWNER,
    repo: 'bb-plugins',
    dryRun: false,
    now: NOW,
    logger: { info() {}, warning: (m) => removeWarnings.push(m), error() {} },
  });
  assert.equal(removeWarnings.length, 1, 'removeLabel failure should warn');
  assert.equal(removeFailGh.added.length, 1);
  assert.equal(removeFailRes.posted.length, 1);
});

test('unlabelled PR where author commits after owner ask waits on review/CI, not "your 👍, please"', () => {
  const unlabelledPrCommit = makePr({
    number: 111,
    created_at: isoBefore(12 * DAY_MS),
    labels: [],
    reviews: [
      { id: 710, user: { login: DEFAULT_OWNER, type: 'User' }, state: 'CHANGES_REQUESTED', submitted_at: isoBefore(9 * DAY_MS) },
    ],
    commits: [
      { author: { login: 'demo-user', type: 'User' }, commit: { committer: { date: isoBefore(8 * DAY_MS) } } },
    ],
    checkRuns: [{ status: 'completed', conclusion: 'success' }],
  });
  const [draft] = pickQuiet([unlabelledPrCommit], NOW);
  assert.equal(draft.number, 111);
  assert.equal(draft.waitingOn, 'review');

  const unlabelledPrCommitFailingCi = makePr({
    ...unlabelledPrCommit,
    number: 112,
    checkRuns: [{ status: 'completed', conclusion: 'failure' }],
  });
  const [ciDraft] = pickQuiet([unlabelledPrCommitFailingCi], NOW);
  assert.equal(ciDraft.waitingOn, 'CI');
});

test('bot comments, reviews, inline replies, and commits do not reset quiet clock (recent-E guard preserved)', () => {
  // Nightly bot comment 1 day ago must NOT suppress E on a 10-day-old human issue.
  const botCommentedIssue = makeIssue({
    number: 113,
    created_at: isoBefore(10 * DAY_MS),
    comments: [
      { user: { login: 'nightly-bot[bot]', type: 'Bot' }, created_at: isoBefore(DAY_MS), body: 'Nightly summary' },
    ],
  });
  const [issueDraft] = pickQuiet([botCommentedIssue], NOW);
  assert.equal(issueDraft.number, 113);
  assert.equal(issueDraft.waitingOn, 'review');

  // Bot review, inline review comment, and commit 1 day ago must NOT suppress E on a 10-day-old PR.
  const botActivePr = makePr({
    number: 114,
    created_at: isoBefore(10 * DAY_MS),
    reviews: [
      { user: { login: 'linter[bot]', type: 'Bot' }, state: 'COMMENTED', submitted_at: isoBefore(DAY_MS) },
    ],
    reviewComments: [
      { user: { login: 'linter[bot]', type: 'Bot' }, created_at: isoBefore(DAY_MS), body: 'Lint note' },
    ],
    commits: [
      { author: { login: 'dependabot[bot]', type: 'Bot' }, commit: { committer: { date: isoBefore(DAY_MS) } } },
    ],
  });
  const [prDraft] = pickQuiet([botActivePr], NOW);
  assert.equal(prDraft.number, 114);

  // Separate recent-E guard still skips a recent E comment posted by github-actions[bot].
  const recentBotE = makeIssue({
    number: 115,
    created_at: isoBefore(20 * DAY_MS),
    comments: [
      {
        user: { login: 'github-actions[bot]', type: 'Bot' },
        created_at: isoBefore(3 * DAY_MS),
        body: renderQuietComment({ author: 'demo-user', waitingOn: 'review' }),
      },
    ],
  });
  assert.deepEqual(pickQuiet([recentBotE], NOW), []);
  assert.equal(evaluateItem(recentBotE, NOW).reason, 'recent-quiet-comment');
});

test('isDryRun defaults true on workflow_dispatch and false on schedule', () => {
  assert.equal(isDryRun({ eventName: 'schedule' }), false);
  assert.equal(isDryRun({ eventName: 'workflow_dispatch' }), true);
  assert.equal(isDryRun({ eventName: 'workflow_dispatch', inputs: {} }), true);
  assert.equal(isDryRun({ eventName: 'workflow_dispatch', inputs: { dry_run: true } }), true);
  assert.equal(isDryRun({ eventName: 'workflow_dispatch', inputs: { dry_run: 'true' } }), true);
  assert.equal(isDryRun({ eventName: 'workflow_dispatch', inputs: { dry_run: false } }), false);
  assert.equal(isDryRun({ eventName: 'workflow_dispatch', inputs: { dry_run: 'false' } }), false);
});

test('runQuietCheck supports dry_run and collects per-item comment errors without stopping others', async () => {
  const openItems = [
    makeIssue({ number: 70 }),
    makeIssue({ number: 71, user: { login: 'other-user', type: 'User' } }),
    makeIssue({ number: 72, user: { login: DEFAULT_OWNER, type: 'User' } }),
  ];

  function createFakeGithub({ failOnNumber = null } = {}) {
    const createdComments = [];
    const listForRepo = async () => openItems;
    const listPulls = async () => [];
    const listComments = async () => [];
    const listReviews = async () => [];
    const listReviewComments = async () => [];
    const listCommits = async () => [];

    return {
      createdComments,
      paginate: async (fn, params) => fn(params),
      rest: {
        issues: {
          listForRepo,
          listComments,
          createComment: async (params) => {
            if (params.issue_number === failOnNumber) {
              throw new Error('simulated 500');
            }
            createdComments.push(params);
          },
        },
        pulls: { list: listPulls, listReviews, listReviewComments, listCommits },
      },
    };
  }

  const logs = [];
  const logger = {
    info: (msg) => logs.push({ level: 'info', msg }),
    error: (msg) => logs.push({ level: 'error', msg }),
  };

  const dryGithub = createFakeGithub();
  const dryResult = await runQuietCheck({
    github: dryGithub,
    owner: DEFAULT_OWNER,
    repo: 'bb-plugins',
    dryRun: true,
    now: NOW,
    logger,
  });
  assert.equal(dryGithub.createdComments.length, 0, 'dry_run must post nothing');
  assert.equal(dryResult.planned.length, 2);
  assert.ok(logs.some((entry) => entry.msg.includes('[dry-run]') && entry.msg.includes('#70')));

  const liveGithub = createFakeGithub({ failOnNumber: 70 });
  await assert.rejects(
    () =>
      runQuietCheck({
        github: liveGithub,
        owner: DEFAULT_OWNER,
        repo: 'bb-plugins',
        dryRun: false,
        now: NOW,
        logger,
      }),
    /#70.*simulated 500/,
  );
  assert.equal(liveGithub.createdComments.length, 1, 'failure on #70 must not stop #71');
  assert.equal(liveGithub.createdComments[0].issue_number, 71);
});

test('quiet-check.yml enforces least-privilege permissions, SHA pins, no event interpolation, and dry_run default true', () => {
  const workflow = readFileSync(join(ROOT, '.github/workflows/quiet-check.yml'), 'utf8');
  const welcome = readFileSync(join(ROOT, '.github/workflows/welcome.yml'), 'utf8');

  // Strict permissions block: only contents: read, issues: write, pull-requests: read.
  const permMatch = workflow.match(/^permissions:\n((?:[ \t]+.+\n)+)/m);
  assert.ok(permMatch, 'quiet-check.yml must declare top-level permissions');
  const permLines = permMatch[1]
    .trim()
    .split('\n')
    .map((line) => line.trim())
    .sort();
  assert.deepEqual(
    permLines,
    ['contents: read', 'issues: write', 'pull-requests: read'],
    'quiet-check.yml must grant only contents: read, issues: write, pull-requests: read',
  );

  // Full 40-char SHA pins matching welcome.yml.
  const usesMatches = [...workflow.matchAll(/uses:\s*([^\s#]+)/g)].map((m) => m[1]);
  assert.ok(usesMatches.length >= 2, 'quiet-check.yml uses checkout and github-script');
  const welcomePins = new Set([...welcome.matchAll(/uses:\s*([^\s#]+)/g)].map((m) => m[1]));
  for (const ref of usesMatches) {
    assert.match(ref, /@[0-9a-f]{40}$/, `action must be pinned to 40-char commit SHA: ${ref}`);
    assert.ok(welcomePins.has(ref), `action pin should match welcome.yml: ${ref}`);
  }

  // No event interpolation, no secrets, no PR checkout/triggers.
  assert.ok(!/\$\{\{\s*github\.event\b/.test(workflow), 'quiet-check.yml must not interpolate github.event.*');
  const scriptMatch = workflow.match(/script:\s*\|\n([\s\S]*)$/);
  assert.ok(scriptMatch, 'quiet-check.yml must have a github-script script block');
  assert.ok(!scriptMatch[1].includes('${{'), 'script block must not contain GitHub Actions expression interpolation');
  assert.ok(!workflow.includes('secrets.'), 'quiet-check.yml must not reference secrets');
  assert.ok(!workflow.includes('pull_request_target'), 'quiet-check.yml must not trigger on pull_request_target');
  assert.ok(!workflow.includes('pull_request.head'), 'quiet-check.yml must never reference PR head');
  assert.match(workflow, /ref:\s*main\b/, 'quiet-check.yml must checkout default branch only');

  // Schedule + workflow_dispatch with dry_run defaulting to true.
  assert.match(workflow, /cron:\s*['"]0 7 \* \* \*['"]/, 'schedule cron must be 0 7 * * *');
  assert.match(
    workflow,
    /workflow_dispatch:\s*\n\s+inputs:\s*\n\s+dry_run:[\s\S]*?type:\s*boolean[\s\S]*?default:\s*true\b/,
    'workflow_dispatch must define boolean dry_run defaulting to true',
  );
});
