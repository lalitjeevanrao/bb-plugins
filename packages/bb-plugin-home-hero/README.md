# Home Hero

A greeting at the top of BB's home screen, with an optional name and an optional icon you upload.

![Home Hero: greetings type and fade in above the home prompt box](docs/demo.gif)

The demo runs Home Hero's own code on a sample page with a made-up name.

Each time you open Home, Home Hero picks a greeting from 30 English phrases and an entrance effect from 11 animations (including the classic typewriter). By default it keeps the split Palatino italic greeting and Georgia small-caps name; an optional setting rotates five local font stacks for the whole phrase.

Also in this collection: [Antigravity Weather](../bb-plugin-antigravity-weather/README.md) lets snow pile up on BB's prompt box, with rain, blossoms and other seasonal effects.

## Install

Requires **BB 0.49.0+**. Tested on macOS.

```sh
bb plugin install git:https://github.com/lalitjeevanrao/bb-plugins.git@home-hero/v0.1.7 --plugin home-hero
```

From a clone: `bb plugin install .` inside this directory.

## Settings

**Greeting name** — up to 80 characters, trimmed. Leave it blank for a greeting without a name.

**Randomize font** — off by default. Turn it on to pick a font from five local font stacks for the whole phrase each time you open Home. When off, the greeting uses Palatino italic and the name uses Georgia small-caps.

**Randomize greeting** — on by default. Turn it off to use **Morning**, **Afternoon** or **Evening** based on local time.

**Animate greeting** — on by default. Turn it off to show the full greeting immediately. Home Hero also shows the full greeting immediately when your system prefers reduced motion.

**Entrance effect** — **Random** by default. Pick one of the 11 entrance animations (such as **Typewriter (left to right)** or **Fade**) to use every time you open Home, or keep **Random** to rotate them. Only applies when **Animate greeting** is on.

**Icon** — optional. Pick a PNG, JPEG or WebP up to 256 KiB. The browser decodes it, the plugin server checks the real file structure and its declared type, then stores it in this plugin's private BB storage. A file that fails validation leaves the previous icon in place. **Remove** returns to a text-only greeting.

![Home Hero settings with the icon upload](docs/screenshots/home-hero-settings.png)

## Privacy

The icon never enters this repository. Uploading sends the file over BB's existing browser–server connection to the BB server that runs the plugin, which stores it in plugin-managed storage (`plugins/home-hero/data.db`) on the server machine. There is no third-party upload service, no analytics and no usage reporting. Uploaded images are checked by content, not only by file extension.

## Compatibility and limits

- The hero is placed at the top of BB's home composer column. If BB changes that layout, the plugin leaves the page usable and logs nothing visible; the greeting simply does not appear until the selector is updated.
- Greeting wording is English (with 24-hour clock local time for time-of-day phrases).
- The host-rendered "Home hero" section heading is hidden with scoped CSS while the plugin is enabled; there is no page-wide styling.

## Development

```sh
npm ci
npm test          # appearance, greeting, lifecycle and server tests
npm run typecheck
npm run build
```

Tests cover icon validation (header-only, truncated and disguised files), name limits, text-only rendering and single-owner cleanup.

Author: **Lalit Rao** · [MIT license](../../LICENSE)
