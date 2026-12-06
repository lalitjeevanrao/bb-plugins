import {
  DEFAULT_TEMPLATES_DIR,
  FOOTER,
  hasBareOwnerMention,
  loadTemplate,
  renderTemplate,
  shouldSkipActor,
} from './render-template.mjs';

export const QUIET_DAYS = 7;
export const QUIET_MS = QUIET_DAYS * 24 * 60 * 60 * 1000;
export const DEFAULT_OWNER = 'lalitjeevanrao';
export const TEMPLATE_ID = 'e-quiet-7-days';
export const WAITING_ON_PLACEHOLDER = 'review | design call | CI | your 👍, please';
export const WAITING_ON_AUTHOR = 'your 👍, please';

const PASSING_CHECK_CONCLUSIONS = new Set(['success', 'neutral', 'skipped']);

function isBotActor(user) {
  const login = user?.login;
  const type = user?.type;
  if (type === 'Bot') return true;
  return typeof login === 'string' && login.toLowerCase().endsWith('[bot]');
}

function collectNonOwnerReactions(item, owner = DEFAULT_OWNER) {
  const ownerLower = String(owner || DEFAULT_OWNER).toLowerCase();
  const raw = [];
  if (Array.isArray(item?.reactions)) {
    raw.push(...item.reactions);
  }
  for (const comment of item?.comments || []) {
    if (
      comment?.user?.login?.toLowerCase() === ownerLower &&
      Array.isArray(comment?.reactions)
    ) {
      raw.push(...comment.reactions);
    }
  }
  for (const reviewComment of item?.reviewComments || []) {
    if (
      reviewComment?.user?.login?.toLowerCase() === ownerLower &&
      Array.isArray(reviewComment?.reactions)
    ) {
      raw.push(...reviewComment.reactions);
    }
  }

  return raw.filter((reaction) => {
    const user = reaction?.user;
    if (!user?.login || typeof user.login !== 'string') return false;
    if (isBotActor(user)) return false;
    if (user.login.toLowerCase() === ownerLower) return false;
    return true;
  });
}

function toTimestamp(value) {
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'string' && value.trim()) {
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? ms : null;
  }
  return null;
}

export function isDryRun({ eventName, inputs } = {}) {
  if (eventName !== 'workflow_dispatch') return false;
  const raw = inputs?.dry_run;
  if (raw === undefined || raw === null || raw === '') return true;
  if (typeof raw === 'boolean') return raw;
  return String(raw).trim().toLowerCase() !== 'false';
}

export function isQuietCheckComment(body, templatesDir = DEFAULT_TEMPLATES_DIR) {
  if (typeof body !== 'string') return false;
  const normalized = body.replace(/\r\n/g, '\n').trim();
  if (!normalized.endsWith(FOOTER)) return false;

  const firstLine = normalized.split('\n', 1)[0].trim();
  const templateFirstLine = loadTemplate(TEMPLATE_ID, templatesDir).body.split('\n', 1)[0].trim();
  const [prefix, suffix] = templateFirstLine.split('{author}');
  if (suffix === undefined) {
    return firstLine === templateFirstLine;
  }
  if (!firstLine.startsWith(prefix) || !firstLine.endsWith(suffix)) {
    return false;
  }
  const authorPart = firstLine.slice(prefix.length, firstLine.length - suffix.length);
  return authorPart.length > 0 && !/\s/.test(authorPart);
}

export function hasRecentQuietComment(
  comments = [],
  now = Date.now(),
  { templatesDir = DEFAULT_TEMPLATES_DIR } = {},
) {
  const nowMs = toTimestamp(now);
  if (nowMs === null || !Array.isArray(comments)) return false;

  for (const comment of comments) {
    if (!isQuietCheckComment(comment?.body, templatesDir)) continue;
    const createdMs = toTimestamp(comment?.created_at);
    if (createdMs === null) continue;
    if (nowMs - createdMs < QUIET_MS) {
      return true;
    }
  }
  return false;
}

export function lastActivityTimestamp(item, owner = DEFAULT_OWNER) {
  const createdMs = toTimestamp(item?.created_at);
  if (createdMs === null) return null;

  let latest = createdMs;
  const consider = (raw) => {
    const ms = toTimestamp(raw);
    if (ms !== null && ms > latest) {
      latest = ms;
    }
  };

  for (const comment of item.comments || []) {
    consider(comment?.created_at);
  }
  for (const review of item.reviews || []) {
    consider(review?.submitted_at ?? review?.created_at);
  }
  for (const reviewComment of item.reviewComments || []) {
    consider(reviewComment?.created_at);
  }
  for (const reaction of collectNonOwnerReactions(item, owner)) {
    consider(reaction?.created_at);
  }
  for (const commit of item.commits || []) {
    consider(
      commit?.committed_at ??
        commit?.commit?.committer?.date ??
        commit?.commit?.author?.date ??
        commit?.date,
    );
  }

  return latest;
}

export function hasFailingOrPendingChecks(item) {
  const runs = item?.checkRuns || item?.checks || [];
  for (const run of runs) {
    if (!run || typeof run !== 'object') continue;
    if (run.status && run.status !== 'completed') return true;
    if (run.status === 'completed' && run.conclusion && !PASSING_CHECK_CONCLUSIONS.has(run.conclusion)) {
      return true;
    }
  }

  const combined = item?.combinedStatus;
  if (combined && typeof combined === 'object') {
    const state = combined.state;
    const count = combined.total_count ?? combined.statuses?.length ?? 0;
    if (state === 'failure' || state === 'error') return true;
    if (state === 'pending' && count > 0) return true;
  }

  return false;
}

export function latestActivityActor(
  item,
  { owner = DEFAULT_OWNER, templatesDir = DEFAULT_TEMPLATES_DIR } = {},
) {
  let latestMs = toTimestamp(item?.created_at);
  const itemAuthor = item?.user?.login ?? item?.author;
  let latestLogin =
    latestMs !== null && typeof itemAuthor === 'string' && !isBotActor(item?.user)
      ? itemAuthor.toLowerCase()
      : null;

  const consider = (rawTimestamp, user, body) => {
    if (isBotActor(user)) return;
    if (isQuietCheckComment(body, templatesDir)) return;
    const ms = toTimestamp(rawTimestamp);
    if (ms === null) return;
    if (latestMs === null || ms >= latestMs) {
      latestMs = ms;
      latestLogin = typeof user?.login === 'string' ? user.login.toLowerCase() : null;
    }
  };

  for (const comment of item?.comments || []) {
    consider(comment?.created_at, comment?.user, comment?.body);
  }
  for (const review of item?.reviews || []) {
    if (review?.state === 'PENDING') continue;
    consider(review?.submitted_at ?? review?.created_at, review?.user, review?.body);
  }
  for (const reviewComment of item?.reviewComments || []) {
    consider(reviewComment?.created_at, reviewComment?.user, reviewComment?.body);
  }
  for (const reaction of collectNonOwnerReactions(item, owner)) {
    consider(reaction?.created_at, reaction?.user, '');
  }

  return latestLogin;
}

export function determineWaitingOn(
  item,
  owner = DEFAULT_OWNER,
  { templatesDir = DEFAULT_TEMPLATES_DIR } = {},
) {
  const ownerLower = String(owner || DEFAULT_OWNER).toLowerCase();
  const lastActor = latestActivityActor(item, { owner, templatesDir });
  if (lastActor === ownerLower) {
    return WAITING_ON_AUTHOR;
  }

  const isPullRequest = Boolean(item?.isPullRequest ?? item?.pull_request);
  if (!isPullRequest) return 'review';

  const reviews = Array.isArray(item?.reviews) ? item.reviews : [];
  const hasOwnerReview = reviews.some(
    (review) =>
      review?.user?.login?.toLowerCase() === ownerLower && review?.state !== 'PENDING',
  );

  if (!hasOwnerReview) return 'review';
  if (hasFailingOrPendingChecks(item)) return 'CI';
  return 'review';
}

export function renderQuietComment({
  author,
  waitingOn = 'review',
  owner = DEFAULT_OWNER,
  templatesDir = DEFAULT_TEMPLATES_DIR,
} = {}) {
  const cleanAuthor = String(author || '').trim().replace(/^@/, '');
  if (!cleanAuthor) {
    throw new Error(`Missing author for template ${TEMPLATE_ID}`);
  }
  const body = renderTemplate(
    TEMPLATE_ID,
    {
      author: cleanAuthor,
      [WAITING_ON_PLACEHOLDER]: waitingOn,
      owner,
    },
    templatesDir,
  );
  if (body.includes('{') || body.includes('}')) {
    throw new Error(`Unresolved placeholder in rendered ${TEMPLATE_ID}: ${body}`);
  }
  if (!body.endsWith(`\n\n${FOOTER}`)) {
    throw new Error(`Rendered ${TEMPLATE_ID} does not end with blank line and footer`);
  }
  if (hasBareOwnerMention(body, owner)) {
    throw new Error(`Rendered ${TEMPLATE_ID} contains a bare @ mention for owner`);
  }
  return body;
}

export function evaluateItem(
  item,
  now = Date.now(),
  { owner = DEFAULT_OWNER, templatesDir = DEFAULT_TEMPLATES_DIR } = {},
) {
  const nowMs = toTimestamp(now);
  if (nowMs === null) {
    throw new Error(`Invalid "now" timestamp: ${now}`);
  }
  if (item?.state && item.state !== 'open') {
    return { post: false, reason: 'closed' };
  }

  const login = item?.user?.login ?? item?.author;
  const type = item?.user?.type;
  if (shouldSkipActor({ login, type, owner })) {
    return { post: false, reason: 'skipped-actor' };
  }

  if (hasRecentQuietComment(item?.comments, nowMs, { templatesDir })) {
    return { post: false, reason: 'recent-quiet-comment' };
  }

  const lastMs = lastActivityTimestamp(item, owner);
  if (lastMs === null) {
    return { post: false, reason: 'missing-timestamp' };
  }
  if (nowMs - lastMs < QUIET_MS) {
    return {
      post: false,
      reason: 'active-within-window',
      lastActivityAt: new Date(lastMs).toISOString(),
    };
  }

  const waitingOn = determineWaitingOn(item, owner, { templatesDir });
  const body = renderQuietComment({ author: login, waitingOn, owner, templatesDir });
  return {
    post: true,
    reason: 'quiet',
    number: item.number,
    isPullRequest: Boolean(item?.isPullRequest ?? item?.pull_request),
    author: login,
    waitingOn,
    body,
    lastActivityAt: new Date(lastMs).toISOString(),
  };
}

export function pickQuiet(items = [], now = Date.now(), options = {}) {
  const picked = [];
  for (const item of items) {
    const decision = evaluateItem(item, now, options);
    if (decision.post) {
      picked.push(decision);
    }
  }
  return picked;
}

export async function runQuietCheck({
  github,
  owner = DEFAULT_OWNER,
  repo,
  dryRun = true,
  now = Date.now(),
  logger = console,
  templatesDir = DEFAULT_TEMPLATES_DIR,
}) {
  const openItems = await github.paginate(github.rest.issues.listForRepo, {
    owner,
    repo,
    state: 'open',
    per_page: 100,
  });

  const openPulls = await github.paginate(github.rest.pulls.list, {
    owner,
    repo,
    state: 'open',
    per_page: 100,
  });
  const prHeadByNumber = new Map(openPulls.map((pr) => [pr.number, pr.head?.sha]));

  const errors = [];
  const enriched = [];

  for (const item of openItems) {
    if (shouldSkipActor({ login: item.user?.login, type: item.user?.type, owner })) {
      continue;
    }

    try {
      const comments = await github.paginate(github.rest.issues.listComments, {
        owner,
        repo,
        issue_number: item.number,
        per_page: 100,
      });

      const isPullRequest = Boolean(item.pull_request);
      let reviews = [];
      let reviewComments = [];
      let commits = [];
      let checkRuns = [];
      let combinedStatus = null;

      if (isPullRequest) {
        reviews = await github.paginate(github.rest.pulls.listReviews, {
          owner,
          repo,
          pull_number: item.number,
          per_page: 100,
        });
        reviewComments = await github.paginate(github.rest.pulls.listReviewComments, {
          owner,
          repo,
          pull_number: item.number,
          per_page: 100,
        });
        commits = await github.paginate(github.rest.pulls.listCommits, {
          owner,
          repo,
          pull_number: item.number,
          per_page: 100,
        });

        const headSha = prHeadByNumber.get(item.number);
        if (headSha) {
          if (github.rest.checks?.listForRef) {
            try {
              const rawRuns = await github.paginate(github.rest.checks.listForRef, {
                owner,
                repo,
                ref: headSha,
                per_page: 100,
              });
              checkRuns = Array.isArray(rawRuns) ? rawRuns : rawRuns?.check_runs || [];
            } catch (err) {
              logger.info(
                `Could not read check runs for PR #${item.number}; falling back to default waiting-on: ${err?.message || err}`,
              );
            }
          }
          if (github.rest.repos?.getCombinedStatusForRef) {
            try {
              const statusResp = await github.rest.repos.getCombinedStatusForRef({
                owner,
                repo,
                ref: headSha,
              });
              combinedStatus = statusResp?.data ?? statusResp ?? null;
            } catch (err) {
              logger.info(
                `Could not read commit status for PR #${item.number}; falling back to default waiting-on: ${err?.message || err}`,
              );
            }
          }
        }
      }

      const ownerLower = String(owner || DEFAULT_OWNER).toLowerCase();
      const reactions = [];

      if (github.rest.reactions?.listForIssueComment) {
        for (const comment of comments) {
          if (comment?.user?.login?.toLowerCase() !== ownerLower || comment?.id == null) continue;
          if (comment?.reactions?.total_count === 0) continue;
          const commentReactions = await github.paginate(github.rest.reactions.listForIssueComment, {
            owner,
            repo,
            comment_id: comment.id,
            per_page: 100,
          });
          reactions.push(...commentReactions);
        }
      }

      if (isPullRequest && github.rest.reactions?.listForPullRequestReviewComment) {
        for (const reviewComment of reviewComments) {
          if (reviewComment?.user?.login?.toLowerCase() !== ownerLower || reviewComment?.id == null) continue;
          if (reviewComment?.reactions?.total_count === 0) continue;
          const rcReactions = await github.paginate(
            github.rest.reactions.listForPullRequestReviewComment,
            {
              owner,
              repo,
              comment_id: reviewComment.id,
              per_page: 100,
            },
          );
          reactions.push(...rcReactions);
        }
      }

      enriched.push({
        ...item,
        isPullRequest,
        comments,
        reviews,
        reviewComments,
        reactions,
        commits,
        checkRuns,
        combinedStatus,
      });
    } catch (err) {
      const message = err?.message || String(err);
      logger.error(`Failed to inspect #${item.number}: ${message}`);
      errors.push({ number: item.number, stage: 'inspect', message });
    }
  }

  const candidates = pickQuiet(enriched, now, { owner, templatesDir });
  const posted = [];
  const planned = [];

  for (const candidate of candidates) {
    if (dryRun) {
      logger.info(
        `[dry-run] Would post quiet check on #${candidate.number} (@${candidate.author}, waiting on: ${candidate.waitingOn}):\n${candidate.body}`,
      );
      planned.push(candidate);
      continue;
    }

    try {
      await github.rest.issues.createComment({
        owner,
        repo,
        issue_number: candidate.number,
        body: candidate.body,
      });
      logger.info(
        `Posted quiet check on #${candidate.number} (@${candidate.author}, waiting on: ${candidate.waitingOn}).`,
      );
      posted.push(candidate);
    } catch (err) {
      const message = err?.message || String(err);
      logger.error(`Failed to post quiet check on #${candidate.number}: ${message}`);
      errors.push({ number: candidate.number, stage: 'comment', message });
    }
  }

  if (errors.length > 0) {
    const summary = errors.map((e) => `#${e.number} (${e.stage}: ${e.message})`).join('; ');
    throw new Error(`Quiet check failed for ${errors.length} item(s): ${summary}`);
  }

  return { dryRun, checked: enriched.length, candidates, posted, planned };
}
