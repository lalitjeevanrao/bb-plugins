# bb-plugins

Four BB plugins, one repository, released independently.

<table>
  <tr>
    <td width="50%"><a href="packages/bb-plugin-antigravity-weather/README.md"><img src="packages/bb-plugin-antigravity-weather/docs/demo.gif" alt="Antigravity Weather: snow falling and piling up on BB's prompt box"></a><br><b>Antigravity Weather</b>: snow piles up on your prompt box</td>
    <td width="50%"><a href="packages/bb-plugin-home-hero/README.md"><img src="packages/bb-plugin-home-hero/docs/demo.gif" alt="Home Hero: a greeting types itself in above the home prompt box"></a><br><b>Home Hero</b>: a greeting on the home screen</td>
  </tr>
  <tr>
    <td width="50%"><a href="packages/bb-plugin-composer-autocollapse/README.md"><img src="packages/bb-plugin-composer-autocollapse/docs/demo.gif" alt="Composer Auto-collapse: the prompt box collapses when you click away and opens again with the draft intact"></a><br><b>Composer Auto-collapse</b>: tidy prompt box, draft kept</td>
    <td width="50%"><a href="packages/bb-plugin-copilot-session-credits/README.md"><img src="packages/bb-plugin-copilot-session-credits/docs/demo.gif" alt="Copilot Session Credits: the AIC counter goes up, then the details panel opens"></a><br><b>Copilot Session Credits</b>: AI Credits for this thread</td>
  </tr>
</table>

The demos run each plugin's code on a sample page with made-up content.

| Plugin | What it does | Screenshots |
| --- | --- | --- |
| [Copilot session credits](packages/bb-plugin-copilot-session-credits/README.md) | GitHub Copilot AI Credits for the current thread, beside the context indicator | [Copilot CLI](packages/bb-plugin-copilot-session-credits/docs/screenshots/copilot-cli.png) · [Pi](packages/bb-plugin-copilot-session-credits/docs/screenshots/pi-copilot.png) |
| [Home Hero](packages/bb-plugin-home-hero/README.md) | Time-of-day greeting and an optional uploaded icon at the top of the home screen | [Home Hero](packages/bb-plugin-home-hero/docs/screenshots/home-hero.png) |
| [Composer Auto-collapse](packages/bb-plugin-composer-autocollapse/README.md) | Collapses an unused prompt box on focus-out or after idle time, without losing the draft | [Settings](packages/bb-plugin-composer-autocollapse/docs/screenshots/settings.png) |
| [Antigravity Weather](packages/bb-plugin-antigravity-weather/README.md) | Antigravity-style seasonal weather around the prompt box: snow that piles up, rain, blossoms and five more | [Snow](packages/bb-plugin-antigravity-weather/docs/screenshots/snow.jpg) · [Hide pill](packages/bb-plugin-antigravity-weather/docs/screenshots/hide-pill.jpg) |

## Install

Requires **BB 0.49.0+** for Home Hero, Composer Auto-collapse and Antigravity Weather, **BB 0.48.1+** for Copilot session credits. Tested on macOS.

Copilot commands below use the latest published tag, `copilot-session-credits/v0.3.8`.
```sh
# Copilot session credits (also needs Pi 1.5.0+ for Pi coverage)
bb plugin install git:https://github.com/lalitjeevanrao/bb-plugins.git@copilot-session-credits/v0.3.8 --plugin copilot-session-credits

# Home Hero
bb plugin install git:https://github.com/lalitjeevanrao/bb-plugins.git@home-hero/v0.1.7 --plugin home-hero

# Composer Auto-collapse
bb plugin install git:https://github.com/lalitjeevanrao/bb-plugins.git@composer-autocollapse/v0.1.2 --plugin composer-autocollapse

# Antigravity Weather
bb plugin install git:https://github.com/lalitjeevanrao/bb-plugins.git@antigravity-weather/v0.1.2 --plugin antigravity-weather
```

Each plugin installs on its own: pick only the ones you want, and update or remove them separately. Use `bb plugin remove <id>` to uninstall.

From a local clone, `bb plugin install . --plugin <name>` installs the same package the tagged release ships.

## Releases

Each plugin has its own tag prefix, so each version moves on its own: `copilot-session-credits/vX.Y.Z`, `home-hero/vX.Y.Z`, `composer-autocollapse/vX.Y.Z` and `antigravity-weather/vX.Y.Z`. Credits releases up to v0.3.6 used bare `vX.Y.Z` tags. Those tags stay, and v0.3.7 also carries a matching bare `v0.3.7` tag so older installs keep updating. See [releasing](docs/releasing.md).

## Privacy

No plugin in this repository talks to an analytics service. Home Hero icons are validated in the plugin server and stored in BB's private plugin storage for that plugin. Composer Auto-collapse only reads focus and draft state in the page; it stores nothing but its own settings. Antigravity Weather stores its settings and the ids of threads where you hid it; Auto uses only the clock and time zone. Credits collect the usage fields described in its [security notes](SECURITY.md).

Screenshots in this repository show live UI with neutral demo data.

## Repository layout

```
packages/bb-plugin-copilot-session-credits/   BB plugin + shared collector
packages/bb-plugin-home-hero/                 Home screen greeting and icon
packages/bb-plugin-composer-autocollapse/     Composer focus-out and idle collapse
packages/bb-plugin-antigravity-weather/       Seasonal weather effects around the composer
test/                                         Collection and install checks
docs/                                         Guides, screenshots, spec and plan
```

Each package is standalone: its own `package.json`, lockfile, tests, build and version. There is no workspace, shared runtime dependency or root `node_modules` requirement.

## Development

Requires Node 22.19+ and BB 0.49.0+:

```sh
npm --prefix packages/bb-plugin-copilot-session-credits ci
npm --prefix packages/bb-plugin-home-hero ci
npm --prefix packages/bb-plugin-composer-autocollapse ci
npm --prefix packages/bb-plugin-antigravity-weather ci
npm test            # credits plugin, collector and install tests
npm run check       # collection index, all plugin tests, typecheck and builds
```

Tests use synthetic inputs and make no paid model calls. Plugin DOM placement and host selectors can change between BB releases.

[Changelog](CHANGELOG.md) · [Releasing](docs/releasing.md) · [MIT license](LICENSE)

Author: **Lalit Rao**
