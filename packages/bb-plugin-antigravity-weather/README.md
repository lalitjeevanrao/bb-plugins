# Antigravity Weather

Antigravity-style weather around BB's prompt box. Snow piles up on its top edge, frost gathers in its corners, and the effect changes with the season.

Not affiliated with or endorsed by Google. "Antigravity" here only describes the look.

![Snow falling and piling up on the prompt box, then the Hide snow pill on hover](docs/demo.gif)

## Install

Requires **BB 0.49.0+**. Tested on macOS.

```sh
bb plugin install git:https://github.com/lalitjeevanrao/bb-plugins.git@antigravity-weather/v0.1.2 --plugin antigravity-weather
```

From a clone: `bb plugin install .` inside this directory.

## Effects

| Effect | What you see | |
| --- | --- | --- |
| Snow | Tiny flakes, big soft flakes and ice crystals. They pile into a cap on the top edge that slowly melts. Frosted corners. | [Screenshot](docs/screenshots/snow.jpg) |
| Rain on glass | Slanted rain. A few drops stay on the edge as beads. | [Screenshot](docs/screenshots/rain.jpg) |
| Cherry blossoms | Petals tumble down and rest on the edge for a while. | [Screenshot](docs/screenshots/blossoms.jpg) |
| Fireflies | Green lights drift and pulse above the composer. | [Screenshot](docs/screenshots/fireflies.jpg) |
| Aurora | Faint ribbons of light ripple across a starry sky. | [Screenshot](docs/screenshots/aurora.jpg) |
| Starfield | Twinkling stars and the odd shooting star. | [Screenshot](docs/screenshots/stars.jpg) |
| Autumn leaves | Leaves spin down and settle on the edge. | [Screenshot](docs/screenshots/leaves.jpg) |
| Embers | Sparks rise from the composer and fade. | [Screenshot](docs/screenshots/embers.jpg) |

Light themes get darker colours so every effect stays visible ([snow on a light theme](docs/screenshots/snow-light.jpg)).

## Auto (the default)

Auto picks an effect from the month, the hour and your time zone. It reads nothing else and sends nothing anywhere.

- **Tropical zones** (India, South-East Asia and similar): snow in December and January, blossoms in February and March, embers in April and May, rain in the monsoon with fireflies on its evenings, and leaves in October and November. Diwali week brings embers in India and Nepal.
- **Northern and southern zones**: snow in winter, blossoms in spring, fireflies in summer, leaves in autumn. The southern hemisphere is six months apart.
- **At night** the sky turns to aurora in winter and stars the rest of the year.

Pick any single effect in settings to turn Auto off.

## Hide it in one thread

Hover the composer and a small **Hide snow ×** pill appears above its right edge (the word follows the effect). Clicking it hides the effect in that thread only; new threads always show it. Hover again and click **Show snow** to bring it back.

![The Hide pill on hover](docs/screenshots/hide-pill.jpg)

Hidden threads are saved on your BB server, so the desktop app and the web viewer agree. On pages without a thread, such as Home, Hide lasts until you leave the page. To turn the effect off everywhere, switch off **Show weather** in settings.

## Settings

| Setting | Default | Meaning |
| --- | --- | --- |
| Show weather | on | Off stops the effect in every thread |
| Effect | Auto | Auto, or one of the eight effects |
| Intensity | Normal | Light, Normal or Heavy |
| Corner glow | on | Tint the corners to match the effect (frost for snow) |

Changes apply to the open page within 30 seconds, or at once when you come back to the window.

## Performance and accessibility

- One small canvas above each visible composer, drawn at about 30 frames a second. Nothing runs while the tab is hidden.
- Particle counts scale with the composer's width and are capped, so a wide window stays cheap.
- The effect never takes clicks; only the pill is clickable.
- With **Reduce motion** turned on in macOS, the plugin draws one still picture and never animates.

## Privacy

No network calls beyond BB's own plugin RPC to this plugin's server. The plugin stores its four settings and the list of thread ids where you clicked Hide (at most 500). It never reads prompts, drafts or messages.

## Compatibility and limits

BB 0.49.0+ (plugin SDK 0.6.132+). A CSS-hidden desktop or compact composer is skipped. If BB changes its composer markup, the plugin draws nothing and the page stays usable.

## Development

```sh
npm ci
npm test          # policy, seasons, effects and jsdom lifecycle tests
npm run typecheck
npm run build
```

Author: **Lalit Rao** · [MIT license](../../LICENSE)
