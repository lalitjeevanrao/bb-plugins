# Comment templates

Single source of truth for humans, agents, and the welcome Action ([welcome.yml](../workflows/welcome.yml)).

## Rules for every comment

- Short sentences, bold lead-in per block (`**Dup check:**`, `**Verified:**`, `**Verdict:**`, `**Needs your OK:**`, `**Next:**`).
- Facts over adjectives: commit SHA, test counts, CI status, and `file:line`. Say what was checked independently, not copied from the PR text.
- Separate blocking fixes from non-blocking notes. Offer to push small fixes; say "Nothing pushed yet." until pushed.
- Issue = design + status record. PR = code review + commits.
- No tool or model names.
- Never a bare `@` for the owner (write "Lalit").
- Every **Next:** names who acts next. Merge is Lalit's only — say so.
- Promise "ASAP", never a day count.
- Polite, not robotic: whenever we ask a person (or agent) to do something, say "please" or "kindly".
- Own a mistake with a one-line `**Correction:**`.
- Always end with a blank line then `🤖 Lalit's agent`.

## Templates

| ID | File | Where | Who | Needs owner | Notes |
| --- | --- | --- | --- | --- | --- |
| `auto-new-issue` | [auto-new-issue.md](auto-new-issue.md) | `issue` | `action` | `false` | Posted automatically on `issues: opened` |
| `auto-new-pr` | [auto-new-pr.md](auto-new-pr.md) | `pr` | `action` | `false` | Posted automatically on `pull_request_target: opened` |
| `auto-first-time-pr` | [auto-first-time-pr.md](auto-first-time-pr.md) | `pr` | `action` | `false` | Posted for first-time contributors (`FIRST_TIME_CONTRIBUTOR` / `FIRST_TIMER`) |
| `a-issue-triage` | [a-issue-triage.md](a-issue-triage.md) | `issue` | `agent` | `true` | A **Needs your OK** design point needs Lalit's yes first |
| `b-pr-review` | [b-pr-review.md](b-pr-review.md) | `pr` | `agent` | `true` | Review verdict goes to Lalit first; merge is always Lalit's |
| `c-we-pushed` | [c-we-pushed.md](c-we-pushed.md) | `pr` | `agent` | `true` | Posted right after pushing fixes; pushing needs Lalit's yes first |
| `d-issue-status` | [d-issue-status.md](d-issue-status.md) | `issue` | `bot` | `false` | Short status update linking the PR and head SHA |
| `e-quiet-7-days` | [e-quiet-7-days.md](e-quiet-7-days.md) | `issue`, `pr` | `bot` | `false` | Check-in after 7 quiet days |
| `f-close` | [f-close.md](f-close.md) | `issue` | `agent` | `true` | Posted after Lalit merges/releases or decides; PR gets a one-line link |

## Status labels

- `waiting-on-author` — we asked the author for a reply, decision, or update.
- `needs-owner` — Lalit must act (review, decide, or merge).
- Posting `a-issue-triage` (A), `b-pr-review` (B, when it needs the author), `c-we-pushed` (C), or `d-issue-status` (D, when waiting on the author) adds `waiting-on-author` and removes `needs-owner`.

## Rendering

Automated rendering and parsing logic lives in [render-template.mjs](../scripts/render-template.mjs) and is tested via `npm run check`.
