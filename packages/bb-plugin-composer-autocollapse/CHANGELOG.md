# Changelog

## 0.1.2

- Store listing: category and screenshots now come from this plugin's own release instead of the old store entry (#49).

## 0.1.1

- Fixed: pinned `cross-spawn` to ^7.1.2 to clear security advisories from the plugin SDK (#34). Build-time only; no change at runtime.

## 0.1.0

- First public release in the `bb-plugins` collection.
- Focus-out and idle collapse with configurable delay and thresholds.
- Draft-preserving, portal-aware and rendered-visibility-aware selection of the live composer.
- Settings apply without a reload; disabling removes all listeners and timers.
- `zod` declared as a runtime dependency and the unused scaffold dependencies removed.
