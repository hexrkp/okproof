# README visuals

| File | What it is |
| --- | --- |
| `demo.svg` | Animated terminal (pure SVG and CSS, no scripts) replaying the real output of `npm run demo`. Shown at the top of the README. Respects `prefers-reduced-motion` by showing the final frame. |
| `logo-mark.svg`, `logo-light.svg`, `logo-dark.svg` | The logo: a check inside square brackets (okproof's own `[okproof:142.1]` tag syntax) with the check breaking out through the right bracket. The two lockups add the wordmark, drawn as strokes so it needs no font. Light is for light backgrounds, dark for dark ones; the README picks with `prefers-color-scheme`. `site/favicon.svg` is a heavier-stroke copy for tiny sizes. All four are written by `node scripts/make-logo.mjs`; edit that script, not the SVGs. |
| `social-preview.png` | 1280x640 social card. Upload it by hand in the repository settings (Settings, General, Social preview); GitHub has no API for it. |

Before and after screenshots live in `examples/demo/out/`; they are written by the demo itself.

## Regenerate

```bash
npm run build
node scripts/make-assets.mjs
```

Needs Node 22 and a local Chrome, Chromium or Edge (`OKPROOF_CHROME` points at a specific binary).
The social card is rendered from an inline HTML page and captured with okproof's own driver
(`src/driver`), so there are no extra dependencies.

The terminal text is copied from the demo run. `make-assets.mjs` checks every criterion line
against `examples/demo/out/ledger-101.md` and stops if they differ, so if you change the demo,
run `npm run demo`, commit the new ledger, update the lines in the script and regenerate.
