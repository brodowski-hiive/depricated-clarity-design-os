Adding a playground panel to a prototype: the plan, the stress-test settings to suggest, and how to install it. Read when the designer asks for a playground, tweaks, or test controls, or when offering one after a build.

## What it is

A small onyx, monospace panel in Clarity colors that opens from a "Playground" launcher in the bottom-right. Testers use it to stress the prototype (empty, many, long text, errors, loading) and to flip between design options. Settings live in the URL, so "Copy link" gives anyone the exact same state (a pop-up explains this to the tester). A **Device** switch at the top flips the prototype between Desktop and Phone (see Device below). `?playground=off` hides it for demos and screenshots; the tilde key (~) opens and closes it, as the title bar says.

It's prototype tooling, not design: it never uses Alloy components. It comes in styles that share one engine; use the default style unless the designer names another (see `references/playground-styles.md`).

## Device

Every playground has a Desktop / Phone switch, built in, so the config doesn't declare it. Phone shows the prototype in a 390px phone frame on a neutral backdrop, scaled to fit the window. It's in the URL too (`?device=phone`), so a copied link opens on the phone.

- **How it works:** the frame holds an iframe of the same page at phone width, so Alloy's responsive classes, media queries and `Drawer / Mobile` patterns switch exactly as on a real phone. A narrow `<div>` can't do that, which is why hand-built phone frames often show the desktop layout squeezed. The panel stays outside the frame and sends its settings in; the ~ key still works with focus inside the frame.
- **Locks:** on Phone, locks see a small screen, so a "Small screens always use…" lock applies there.
- **Limits:** navigating inside the frame isn't written to the address bar, so Copy link opens the page the frame started on. Switching device reloads the prototype, so in-page state (an open dialog, typed text) resets.
- **Desktop-only prototypes:** set `device: false` in the config to hide the switch. Do this only when the designer says the screen is desktop-only.

## Holiday season (Dec 12–31, 2026)

From Dec 12 through Dec 31, 2026, every playground shows the `snowday` style (8-bit window, Snowball mode, snowfall; see `references/playground-styles.md`) in place of the prototype's own style, and switches back by itself on Jan 1, 2027. The date check is in `engine.ts` and uses the viewer's local time; the provider loads the snowday panel, its CSS and the pixel fonts only in season, so they cost nothing the rest of the year. `?snowday=1` turns it on outside those dates (use it to verify), `?snowday=0` turns it off.

Only prototypes with the current shared files get it, so update existing playgrounds (step 1 below) before Dec 12.

The frame only shows what the app does at 390px. In the plan, say what Phone will show ("the list stacks under 640px"). If the prototype has no mobile layout yet, say Phone will show the desktop layout squeezed, and offer to build one with Alloy's responsive classes and mobile components.

## 1. Propose a plan first

Read the prototype's screens and data. If `design-os-stress-test-design` has already run on this screen, start from its variables and riskiest combinations rather than guessing. Then suggest settings in a short table and ask the designer to confirm, cut, or add:

| Control | Type | Values | Why |
|---|---|---|---|
| Fund offerings | Range | 0–50, default 6 | Empty state, one row, and a long scrolling list |
| Long names | Toggle | off | Truncation in rows and the rail |
| Load error | Toggle | off | Shows the Alloy Alert |

Suggest only what this prototype can show. Every control must change something visible; a toggle that does nothing is worse than none.

## 2. What to suggest

Always offer the **baseline presets** that apply: Default, Empty, One, Many, Long text, Error, Loading.

Then pick what's on screen. The edge cases come from `design-os-stress-test-design`'s categories (length, volume, numbers, dates, states, people and roles), with values from the Extremes in `design-os-fill-mock-data`'s `references/domain-data.md`; don't keep a separate list here. As controls, they usually become:

- **Lists and tables:** item count (0 to well past one screen); one item; exactly one page and one over (pagination); all items in one status; sorting or filters returning nothing.
- **Text, numbers and dates:** a toggle per extreme (long names, unbroken strings, missing optional fields, very large or fractional numbers, price unavailable, expiring soon).
- **Forms:** prefilled vs empty, validation errors on every field, submitting, server error after submit, success.
- **Loading and network:** loading skeleton, slow load (a few seconds), load error, partial failure (one section fails).
- **People and access:** role (viewer, admin), new user vs power user, account not verified, feature not available.
- **Clarity specifics:** stale or delayed price, listing closed or expired, no activity yet.
- **Design options:** layout, density, or visual variants the designer is choosing between, as Design choices. Lock a choice when the screen forces it ("Small screens always use condensed rows").

States should render real Alloy states: `EmptyState` for empty, `Skeleton` for loading, `Alert` for errors, `Toast` for action results. If Alloy has no component for a state, list it as a gap.

## 3. Install

1. Copy the five files from this skill's `assets/playground/` into the prototype at `src/playground/`, unchanged: `engine.ts`, `provider.tsx`, `device.tsx`, `panel.tsx`, `playground.css`. For another style, take `panel.tsx` and `playground.css` from its folder instead (`references/playground-styles.md`). Also copy the holiday files, unchanged but renamed, whatever the style: `styles/snowday/panel.tsx` as `src/playground/snowday-panel.tsx` and `styles/snowday/playground.css` as `src/playground/snowday.css`, and add `@fontsource/press-start-2p` and `@fontsource/vt323` to the prototype (the provider imports them in season; the build fails without them). If the files already exist, compare and update to the skill's version.
2. Write `src/playground/config.ts` from the approved plan, using `assets/playground/config.example.ts` as the pattern. Groups, in this order: Data, States, Content, Design, Access. Use the designer's words for labels.
3. Import `./playground/playground.css` from the app's CSS entry, after the Alloy imports.
4. Wrap the app in `client.tsx`: `<PlaygroundProvider config={playground}><App /></PlaygroundProvider>`.
5. Read settings where they matter: `const s = usePlayground(playground);`. Put fake-data generation in `src/data/` driven by those settings (`makeFunds({ count: s.items, longText: s.longText })`), not scattered through components.
6. Verify in the browser: the launcher shows, each control visibly changes the page, presets apply, Copy link reproduces the state in a new tab, and `?playground=off` hides it. Switch to Phone: the frame shows the mobile layout, controls still change it, ~ works after clicking inside the frame, and the console is clean. Open `?snowday=1`: the snowday window replaces the panel and S throws snowballs.

Prototypes that aren't React (plain HTML) don't get the playground; say so and offer to move the prototype to React.

## Existing playgrounds

`apps/fund-offerings` has an older retro-style playground, the origin of the dopetycoon style. Don't convert existing ones unless asked; new playgrounds always use these files, in the default style or the one the designer names.
