# Contributing

Contributions are welcome. Keep changes focused and easy to verify.

## Before you open a PR

1. **Open an issue first** using the [bug report](.github/ISSUE_TEMPLATE/bug.yml) or [feature request](.github/ISSUE_TEMPLATE/feature.yml) form. Issues are the design and status record for every change.
2. **Keep PRs small, one cause per PR.** Each plugin under `packages/` is standalone — do not add dependencies between sibling packages or on root `node_modules`.
3. **Add a test that fails without your change** and passes with it.
4. **Make sure CI checks pass locally** before opening the PR:
   ```sh
   npm run check
   npm test
   ```
5. **Use neutral demo data only.** Never commit personal avatars, icons, conversations, credentials, machine paths, or private artwork — including in intermediate commits or screenshots. For security issues, follow [SECURITY.md](SECURITY.md).

## What happens after you open

- **Auto reply:** A workflow labels your issue or PR and posts an immediate acknowledgement.
- **Review ASAP:** Design and code are reviewed against tests, builds, and CI. For small follow-up fixes, we may offer to push commits to your branch after checking with you first.
- **Merge and release:** Lalit merges reviewed PRs with green CI and handles version bumps, `CHANGELOG.md`, and immutable release tags (see [releasing](docs/releasing.md)).
- **Credit kept:** You stay the commit author, and release notes credit you.

Maintainer comment conventions and reply templates live in [.github/comment-templates](.github/comment-templates/README.md).
Agent roles and model assignments live in [.bb/roles.toml](.bb/roles.toml).
