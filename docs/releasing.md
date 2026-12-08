# Release checklist

The latest credits release is `copilot-session-credits/v0.3.7` (follows the v0.3.0 breaking canonical plugin ID rename). The implementation uses released BB APIs and requires no BB core feature approval. Copilot CLI works from the BB installation; Pi requires its separately installed companion and an authenticated Pi 1.5.0+ runtime.

## Validate the source

1. Run `npm --prefix packages/bb-plugin-copilot-session-credits ci` and `npm test` from a clean source snapshot. The suite builds the actual BB package and tests real Pi package installation/loading with synthetic transport.
2. Install the candidate in BB 0.48.1+, inspect setup/usage details and verify copied commands. Exercise readiness, history preservation, host failures, supported/unsupported runtime and removal behavior. Do not claim a live billing audit or untested platforms/hosts.
3. Capture real installed UI in a clean demo thread. Keep private conversations, identifiers, usage and machine paths out of public images. Never substitute drawn mockups or fabricated billing totals.
4. Review manifests, immutable install commands, MIT notices and author Lalit Rao. Derive `copilot-session-credits` from the BB package name using BB Guide's helper.

## Publish the Git release

Destination: public `lalitjeevanrao/bb-plugins` (renamed from `copilot-session-credits`; old URLs redirect); root Pi package and `packages/bb-plugin-copilot-session-credits` share one version (currently 0.3.7). Credits releases are tagged `copilot-session-credits/vX.Y.Z`. The older bare `vX.Y.Z` tags (v0.2.0 to v0.3.6) stay where they are, so existing pinned sources keep resolving to the same commits after the repository rename. Leave npm `private: true`; no npm/PyPI publication is needed.

Release from `main`, which contains the public history. Never merge or push the private `implementation/monorepo` branch: it contains historical screenshots excluded from publication. Exclude dependencies, build output and local review artifacts.

Before a future release mutation, show the exact authenticated account, destination, release SHA, package/version, immutable tag and remote commands as required by BB Guide's submit-a-plugin release checkpoint. Publish only the reviewed source; never retag a release. Enable private vulnerability reporting.

After publication, verify public access, CI and fresh installation from both commands in README. A pinned source does not follow new versions automatically.

## Collection releases

The repository hosts three plugins. Each package stands alone with its own lockfile, tests and version; the root `package.json` only coordinates checks and carries the credits/Pi version.

1. Rename and push in this order: rename the GitHub repository, update `origin`, confirm both the old and new URLs resolve the recorded credits tags to their existing commits, push the reviewed branch, open the PR, merge after CI, then tag.
2. Credits releases use `copilot-session-credits/vX.Y.Z`, for example `copilot-session-credits/v0.3.7`. The root Pi package always matches the credits package version, and the Pi install command and the READMEs name the current prefixed tag. The collection check in `test/collection-test.mjs` fails when they drift.
3. Home Hero, Composer Auto-collapse and Antigravity Weather use prefixed tags: `home-hero/v0.1.6`, `composer-autocollapse/v0.1.1`, `antigravity-weather/v0.1.0`. Bump only the package that changed. Always use the plugin id as the prefix; never `bb-plugin-<id>/vX.Y.Z`. When both forms exist, `bb plugin publish --check` follows the long form and ignores a newer plugin-id tag.
4. Both new plugins declare their BB and plugin SDK engines; the exact tested floors are recorded in each release receipt. The collection check only requires a valid version and declared engines, so a package can ship a patch release without touching the root test. CI installs the tested `bb-app` host (0.49.0 today), which keeps those floors exercised.
5. Verify each tag from a clean machine: `bb plugin install git:https://github.com/lalitjeevanrao/bb-plugins.git@home-hero/v0.1.6 --plugin home-hero` (and the matching command for each other plugin, for credits `...@copilot-session-credits/v0.3.7 --plugin copilot-session-credits`), then confirm the plugin builds, loads and its settings page opens.
6. Release notes describe the plugin that changed. Do not retag a release; publish a new patch instead.
7. Compatibility tag for credits. BB saves the tag prefix when a plugin is installed, so an install made from the old bare-tag source only follows bare `vX.Y.Z` tags and would stay on its current version if only the prefixed tag were published. Until Lalit says to stop, tag each credits release twice on the same commit: `copilot-session-credits/vX.Y.Z` (the release; the marketplace crawler reads it) and `vX.Y.Z` (a copy for installs that follow bare tags). Push both together, only after Lalit's OK. Never delete, move or retag either one.

## Submit to BB Community

Read the current `get-bb/marketplace` README, v2 schema, categories, icon rules and representative entries before submission. Check id availability and reserved ids.

Prepare:

- `entries/copilot-session-credits.json`: Copilot session credits; author Lalit Rao / lalitjeevanrao; category token-usage-and-limits; public Git source, subdir `packages/bb-plugin-copilot-session-credits`, range `^0.3.0`.
- A square theme-aware coin icon under `icons/`, <=256 KB, named with the first eight SHA256 characters.
- `overview/copilot-session-credits.md`, copied from PLUGIN_OVERVIEW.md, under 4000 characters with permitted Markdown and absolute HTTPS links.
- Two or three actual installed-UI screenshots under `screenshots/copilot-session-credits/`, each >=1200 px wide and <=2 MiB. Reference every included image.

The listing must disclose authenticated Copilot access, Pi's separate companion installation, Pi 1.5.0+, tested platform and partial coverage.

Run `npm ci --ignore-scripts`, `npm run build`, `npm test`, `npm run gate:v1`, and `npm run check`. The final check resolves public sources and therefore needs the release to exist. Commit only entry/icon/overview/referenced screenshots. Open the marketplace PR with source/range, validation, requirements, screenshot descriptions and overview provenance. Report the PR URL and state accurately; submission is complete when opened and validated, while listing availability requires maintainer merge.

Use PR title **Add plugin entry: copilot-session-credits**. Include the immutable v0.3.3 tag and its exact released commit once known; do not submit invented provenance. The listing hook is **Track reported GitHub Copilot credit usage for each BB thread.** Keep the Pi partial-coverage caveat. Open the overview with source/coverage differences rather than repeating this hook.

The PR body must disclose that BB plugins run with full trust/user permissions and state the factual data boundary: thread/provider identity, Copilot CLI usage checkpoints and Pi usage receipts/status; no prompt, response or credential collection and no analytics endpoint. Disclose the bounded local CLI log-tail read described in SECURITY.md. Validate against the current marketplace schema and range `^0.3.0` after the tag is published.
