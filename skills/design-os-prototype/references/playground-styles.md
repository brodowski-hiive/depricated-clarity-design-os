Playground styles: the looks the playground panel comes in, how to install one, and how to add a new one. Read when the designer names a style, asks for a different-looking playground, or wants to save their own panel as a style.

## What a style is

A style is only the panel's look: a `panel.tsx` and a `playground.css`. Every style runs on the same `engine.ts`, `provider.tsx` and `device.tsx`, so it reads the same `config.ts`, keeps settings in the URL, and has the Device switch, presets, locks, Copy link, Reset, `?playground=off` and the ~ key. Switching styles never touches the prototype's config or components. Every install also carries snowday as `snowday-panel.tsx` and `snowday.css`, which the provider shows in place of the chosen style Dec 12–31, 2026 (see Holiday season in `references/playground.md`).

## Styles

| Style | Files | Look | Extra install |
|---|---|---|---|
| Default | `assets/playground/panel.tsx`, `assets/playground/playground.css` | Onyx, monospace dev-tool window in Clarity colors | None |
| dopetycoon | `assets/playground/styles/dopetycoon/` | Retro pixel "Playground.exe" window: pastel option groups on a grid, pixel fonts, draggable, resizable from any edge or corner, maximize, option groups flow into columns when the window is wide | `@fontsource/press-start-2p` and `@fontsource/vt323` |
| snowday | `assets/playground/styles/snowday/` | dopetycoon's 8-bit "Playground.exe" window dressed for the holidays: berry title bar with pixel snow on it and falling past it, ice-blue grid, holly and gold tabs. Same drag, resize and maximize. Adds Snowball mode (below) and a "Let it snow" pixel snowfall switch | `@fontsource/press-start-2p` and `@fontsource/vt323` |

Use Default unless the designer names another style or asks for a different look ("make it festive", "holiday playground", "snowballs" mean snowday). If they ask what's available, show this table.

### Snowball mode (snowday)

A holiday toy for testers, not a stress test. Press S anywhere in the prototype (or the snowball button beside the launcher, or Snowball mode in the window's Holiday group) and click to throw 8-bit snowballs at the UI from a candy-cane launcher at the bottom of the screen; hold for a flurry; Esc or Stop ends it. Everything is drawn on a 4px pixel grid. Splats stick for a few seconds then melt in steps with icicle drips, the button, card or text a snowball hits wobbles in sprite-like steps, and a counter shows hits.

Nothing in the prototype changes: splats are drawn on a canvas layer above the page (under the panel), and wobbles are temporary Web Animations composited on top of the element's own transform. The layer only takes the pointer while Snowball mode is on, so the prototype can't be clicked until it's off. It works in the phone frame too (it reaches into the same-origin iframe to find what was hit), but S only works while the outer page has focus: click outside the phone first, or use the snowball button. With reduced motion on, wobbles and snowfall are off; snowballs still fly. Snowball mode and snowfall aren't settings: they're not in the URL, Copy link or Reset.

## Install a style

1. Follow the install in `references/playground.md`, with one change to step 1: copy `engine.ts`, `provider.tsx` and `device.tsx` from `assets/playground/`, then `panel.tsx` and `playground.css` from the style's folder. Copy them unchanged.
2. Add the style's extra packages, if any, to the prototype (in ai-prototypes: `pnpm --filter "./apps/<name>" add <packages>` from the repo root).
3. Verify as usual, plus anything the style adds (for dopetycoon: drag an edge, maximize and restore; for snowday: drag an edge and maximize, press S, throw at a button and see it wobble, Esc, and turn Let it snow on and off).

To switch an existing prototype to another style, replace only `src/playground/panel.tsx` and `src/playground/playground.css`.

## Add a style

When a designer wants their own look ("a playground like dopetycoon, but…", "save my panel as a style"):

1. **Name it.** Short, lowercase, hyphenated. Create `assets/playground/styles/<name>/`.
2. **Start from a style** (usually Default or dopetycoon): copy its `panel.tsx` and `playground.css`, then change the look. To save a panel the designer already built in a prototype, start from that prototype's files.
3. **Keep the contract**, so any prototype can switch to it:
   - `panel.tsx` exports `PlaygroundPanel` with no props and reads everything through `usePlaygroundState()` from `./provider`.
   - It renders the Device switch first (from `device` and `setDevice`; nothing when `device` is null), all three option types (choice, toggle, range), presets, lock notes, Copy link with its "Link copied" message, and Reset; it handles the ~ key; it stays out of the way of `?playground=off` (the provider handles that).
   - All CSS is scoped under one class and sits above the page (`position: fixed`, a very high `z-index`). No Alloy components or classes: the panel must never look like part of the design.
   - The window keeps a fixed height, so it doesn't jump as notes appear (see Lessons logged in `SKILL.md`).
   - The header comment says it's copied verbatim by `design-os-prototype` and names the style.
4. **Test it** in a prototype with the example config (`assets/playground/config.example.ts`): every control changes the settings, the Device switch flips to the phone frame and back, presets apply, Copy link and Reset work, ~ opens and closes, and the console is clean.
5. **List it** in the Styles table above, with any extra packages.
