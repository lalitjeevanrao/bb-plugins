# Changelog

## Unreleased — bb-plugins collection

- The repository now hosts three independently released BB plugins: Copilot session credits, Home Hero and Composer Auto-collapse.
- Home Hero: greeting with an optional name and a validated icon upload.
- Composer Auto-collapse: focus-out and idle collapse that keeps drafts.
- Home Hero and Composer Auto-collapse use `home-hero/` and `composer-autocollapse/` tag prefixes.

## [0.3.8] — 2026-12-08

- Store listing: credits set their own category (Token usage & limits) and screenshots, which moved into the plugin folder (#49).

## [0.3.7] — 2026-12-08

- Release tags: credits now use `copilot-session-credits/vX.Y.Z`, the same style as the other plugins, so the BB marketplace can list the plugin from its own releases (#43).
- v0.3.7 also carries a bare `v0.3.7` tag on the same commit, so installs that follow bare `vX.Y.Z` tags still receive it. Tags v0.2.0 to v0.3.6 are unchanged.
- The Pi install command shown in the plugin and in the docs now names `copilot-session-credits/v0.3.7`. Update the Pi companion to this source. No change to accounting, receipts or the BB plugin's behaviour.

## [0.3.6] — 2026-12-06

- Fixed: pinned `cross-spawn` to ^7.1.2 to clear security advisories from the plugin SDK (#34). Build-time only; no change at runtime.

## [0.3.5] — 2026-12-05

- Pi collector archives closed receipts automatically. From 224 entries it moves the oldest receipts that end in `capture_stopped` or `capture_truncated` into `~/.pi/agent/copilot-session-credits-archive/<session>/`, down to 192. The move is a hard link then unlink under `.capture-lock`. It never overwrites or deletes, and it never touches live or malformed receipts. A receipt that has not been closed moves only under the crash-leftover rule below.
- A full receipt folder no longer turns capture off for the session. Copilot calls still run, `/copilot-probe status` shows `collector-full`, and capture resumes on the next call once a slot is free. Missed calls stay marked as missing.
- BB reads the archive shards of the thread's sessions, so totals survive archiving and each receipt counts once.
- Receipts left by a crashed or killed Pi move to the archive once their process has provably exited (same machine; earlier boot, or no such process in the same boot and PID namespace) and they have been unchanged for 10 minutes. Older leftovers without a writer identity stay manual.
- An allocation lock left by a crashed process is recovered automatically when its recorded owner provably exited. A lock without an owner is never taken.
- BB caches parsed receipts that have not changed (up to 64 MiB), so long threads stay within the per-refresh read budget. Archive shards hold up to 4096 receipts.
- Startup-status leftovers of exited processes, abandoned temporary files and empty session folders are cleaned up automatically. Status files written by older versions are left alone.
- Pi install command and docs now point at v0.3.5. Update both the BB plugin and the Pi companion; an older BB plugin does not read the archive.

## [0.3.4] — 2026-11-16

- Keep Pi credits after editing or rewinding a message. BB forks the Pi session from `pi_<uuid>` to `thr_<thread id>`; the collector, readiness marker, contract and host now accept both names.
- Total every Pi session the BB thread has used (all `thread/identity` events), not only the latest one.
- Recover receipts already written with `providerSession: null` for a `thr_` session by matching the native session hash from the BB bridge file header (first 4 KiB only).
- Never show "Set up credits" when the session identity is pending or unrecognised.
- Pi install command and docs now point at v0.3.4. Update both the BB plugin and the Pi companion.

## [0.3.3] — 2026-11-09

- Distinguish interim zero placeholders from final Pi Chat Completions billing; count the final amount once only with successful completion and matching response identity.
- Recognize validated Pi Copilot Chat Completions chunks without `object`/`type` markers; reject explicitly conflicting markers and preserve unknown-shape exclusion.
- Keep conflicting/invalid evidence excluded, legacy receipts conservative and coverage partial. No changes to Copilot CLI accounting.
- Add offline native-SDK-to-host regression coverage for repeated zero chunks followed by 7.5669 AIC; update both BB and Pi components together.

## [0.3.2] — 2026-11-09

- Show Copilot credits for the official registry provider `acp-github-copilot-cli` and the exact custom variants `acp-copilot-quiet` and `acp-copilot-fm`.
- Cover expanded/compact visibility, environment-host routing, exact-session isolation and cumulative usage checkpoints for all supported CLI IDs. Unrelated ACP providers remain unsupported.

## [0.3.1] — 2026-11-07

- Keep recorded usage status independent from Pi collector readiness and BB connection state.
- Show Pi setup guidance only before usage is recorded; rely on automatic status refresh instead of a redundant Retry check.
- Show non-ready Pi collector diagnostics under Details.

## [0.3.0] — 2026-11-07

- Breaking: rename the BB plugin ID/package to `copilot-session-credits`; display name remains Copilot session credits.
- New Pi writes use the renamed receipt/status roots. Continue reading legacy roots without moving or deleting user data.
- Document removing the old BB ID and replacing the existing Pi companion source to avoid duplicate installations.
- Clarify reported usage, source-specific coverage, full-trust permissions and data boundaries.

## [0.2.2] — 2026-11-06

- Keep setup and recorded credits in the composer footer before context usage is available.
- Fix disclosure interaction in the anchored details panel.
- Replace setup-only screenshots with live Copilot CLI and Pi usage examples.

## [0.2.1] — 2026-11-06

- Open credit details beside the indicator, without a centered modal or backdrop.
- Add real BB screenshots to the repository and README.
- Shorten installation instructions and marketplace copy.

## [0.2.0] — 2026-11-06

First public release. Author: Lalit Rao.

- Display GitHub Copilot session credits beside BB’s context indicator, with exact amounts and coverage details.
- Read native Copilot CLI checkpoints directly from the session’s execution host.
- Guide Pi users through a separate companion installation, with a pinned command and copy/retry controls.
- Report session-specific Pi readiness separately from usage. Preserve recorded credits when capture is unavailable.
- Keep receipts local and private, with bounded reads and capture limits.

Requires BB 0.48.1+. Pi capture requires authenticated Pi 1.5.0+ and its companion; coverage is partial. Tested locally on macOS. Missing telemetry is never a zero-credit assertion or a complete invoice total.
