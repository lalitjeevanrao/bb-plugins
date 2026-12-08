# Release checklist

The latest credits release is `copilot-session-credits/v0.3.8` (follows the v0.3.0 breaking canonical plugin ID rename). The implementation uses released BB APIs and requires no BB core feature approval. Copilot CLI works from the BB installation; Pi requires its separately installed companion and an authenticated Pi 1.5.0+ runtime.

## Validate the source

1. Run `npm --prefix packages/bb-plugin-copilot-session-credits ci` and `npm test` from a clean source snapshot. The suite builds the actual BB package and tests real Pi package installation/loading with synthetic transport.
2. Install the candidate in BB 0.48.1+, inspect setup/usage details and verify copied commands. Exercise readiness, history preservation, host failures, supported/unsupported runtime and removal behavior. Do not claim a live billing audit or untested platforms/hosts.
3. Capture real installed UI in a clean demo thread. Keep private conversations, identifiers, usage and machine paths out of public images. Never substitute drawn mockups or fabricated billing totals.
4. Review manifests, immutable install commands, MIT notices and author Lalit Rao. Derive `copilot-session-credits` from the BB package name using BB Guide's helper.

## Publish the Git release

Destination: public `lalitjeevanrao/bb-plugins` (renamed from `copilot-session-credits`; old URLs redirect); root Pi package and `packages/bb-plugin-copilot-session-credits` share one version (currently 0.3.8). Credits releases are tagged `copilot-session-credits/vX.Y.Z`. The older bare `vX.Y.Z` tags (v0.2.0 to v0.3.6) stay where they are, so existing pinned sources keep resolving to the same commits after the repository rename. Leave npm `private: true`; no npm/PyPI publication is needed.

Release from `main`, which contains the public history. Never merge or push the private `implementation/monorepo` branch: it contains historical screenshots excluded from publication. Exclude dependencies, build output and local review artifacts.

Before a future release mutation, show the exact authenticated account, destination, release SHA, package/version, immutable tag and remote commands as required by BB Guide's submit-a-plugin release checkpoint. Publish only the reviewed source; never retag a release. Enable private vulnerability reporting.

After publication, verify public access, CI and fresh installation from both commands in README. A pinned source does not follow new versions automatically.

## Collection releases

The repository hosts four plugins. Each package stands alone with its own lockfile, tests and version; the root `package.json` only coordinates checks and carries the credits/Pi version.

1. Rename and push in this order: rename the GitHub repository, update `origin`, confirm both the old and new URLs resolve the recorded credits tags to their existing commits, push the reviewed branch, open the PR, merge after CI, then tag.
2. Credits releases use `copilot-session-credits/vX.Y.Z`, for example `copilot-session-credits/v0.3.7`. The root Pi package always matches the credits package version, and the Pi install command and the READMEs name the current prefixed tag. The collection check in `test/collection-test.mjs` fails when they drift.
3. Home Hero, Composer Auto-collapse and Antigravity Weather use prefixed tags: `home-hero/v0.1.7`, `composer-autocollapse/v0.1.2`, `antigravity-weather/v0.1.2`. Bump only the package that changed. Always use the plugin id as the prefix; never `bb-plugin-<id>/vX.Y.Z`. When both forms exist, `bb plugin publish --check` follows the long form and ignores a newer plugin-id tag.
4. Both new plugins declare their BB and plugin SDK engines; the exact tested floors are recorded in each release receipt. The collection check only requires a valid version and declared engines, so a package can ship a patch release without touching the root test. CI installs the tested `bb-app` host (0.49.0 today), which keeps those floors exercised.
5. Verify each tag from a clean machine: `bb plugin install git:https://github.com/lalitjeevanrao/bb-plugins.git@home-hero/v0.1.7 --plugin home-hero` (and the matching command for each other plugin, for credits `...@copilot-session-credits/v0.3.8 --plugin copilot-session-credits`), then confirm the plugin builds, loads and its settings page opens.
6. Release notes describe the plugin that changed. Do not retag a release; publish a new patch instead.
7. Compatibility tag for credits. BB saves the tag prefix when a plugin is installed, so an install made from the old bare-tag source only follows bare `vX.Y.Z` tags and would stay on its current version if only the prefixed tag were published. Until Lalit says to stop, tag each credits release twice on the same commit: `copilot-session-credits/vX.Y.Z` (the release; the marketplace crawler reads it) and `vX.Y.Z` (a copy for installs that follow bare tags). Push both together, only after Lalit's OK. Never delete, move or retag either one.

## Marketplace listing

Listings are self-service. The BB marketplace crawler lists a plugin from this repository when the repository has the GitHub topic `bb-plugin` (set since 2026-12-08) and the package has a release tag in the form above. There is no marketplace PR to open.

1. Before tagging, run `bb plugin publish --check` in the package directory. It must show the plugin-id tag prefix and no errors.
2. The listing reads `bb.description`, `bbMarketplace` (category, screenshots) and `PLUGIN_OVERVIEW.md` from the tagged package. A package without its own category or screenshots keeps the ones from its earlier curated entry.
3. About 30 minutes after the tag is pushed, confirm the listing in `https://getbb.app/marketplace/index/v1/report.json` under `github:lalitjeevanrao/bb-plugins/packages/<package dir>`.
4. Screenshots and overview use neutral demo data only. Never include private threads, usage figures or machine paths.
