Skins: the looks the comment layer comes in, so it can match a prototype's playground style. Read when the prototype has a playground style, or the designer wants the comments to look different.

A skin is one CSS file. Every skin gets every feature (replies, screenshots, owners, modals), because the component never changes.

## Skins

| Skin | File | Look | Matches |
|---|---|---|---|
| `instagram` (default) | built into `assets/comments.css` | Instagram-style comments: white, rounded, gradient avatar rings, blue Post | Prototypes with no playground, or the Default playground style |
| `dopetycoon` | `assets/skins/dopetycoon.css` | Retro pixel "Comments.exe" window, pixel fonts, chunky shadows | The dopetycoon playground style |

## Pick a skin

- The prototype's `src/playground/playground.css` says "dopetycoon style" in its header: use `dopetycoon` without asking.
- Another playground style with a matching skin here: use it without asking.
- No playground, the Default style, or no matching skin: use `instagram` and don't ask. If the designer wants it to match a style with no skin yet, offer to make one (below).

## Install a skin

1. Copy `assets/skins/<skin>.css` to `apps/<app>/src/components/comment-skins/<skin>.css`.
2. Add any fonts its header comment lists. dopetycoon needs `@fontsource/press-start-2p` and `@fontsource/vt323`, already there if the app has a dopetycoon playground.
3. Import it next to the component and pick it: `import "./comment-skins/<skin>.css";` and `<PrototypeComments skin="<skin>" … />`.

Anyone can preview an imported skin without a code change by adding `?comments-skin=<skin>` to the URL.

## Make a skin

When a designer wants the comments to match their own playground or taste:

1. **Name it** like the playground style it matches: short, lowercase, hyphenated.
2. **Start from a copy of `assets/skins/dopetycoon.css`.** It touches every part of the layer, so it doubles as a checklist. Restyle it with colors, fonts, borders and shadows from their playground's CSS.
3. **Keep the contract:**
   - Scope every rule to `.pc-root[data-skin="<name>"]`, so it applies only when picked and can't leak into the page.
   - Start with the color variables on `.pc-root[data-skin="<name>"]`: `--pc-text`, `--pc-muted`, `--pc-line`, `--pc-line-2`, `--pc-hover`, `--pc-blue` (accent and Post), `--pc-blue-off`, `--pc-red` (hearts), `--pc-ring` (avatar ring). That alone recolors most of the layer.
   - Then restyle by class: `.pc-panel`, `.pc-panel-head`, `.pc-title`, `.pc-tabs` / `.pc-tab`, `.pc-item`, `.pc-avatar` / `.pc-ring`, `.pc-pill`, `.pc-composer`, `.pc-outline` / `.pc-outline-label`, `.pc-pin` / `.pc-pin-heart`, `.pc-fake-input`, `.pc-reply-input`, `.pc-name`, `.pc-shot`, `.pc-kbd`.
   - Where `comments.css` uses `!important` (mostly on buttons), the skin needs it too.
   - CSS only: never change `comments.tsx`. To rename visible text, use `font-size: 0` plus `::after { content: … }` (see dopetycoon's "Comments.exe").
   - No Alloy: the layer must never look like the design.
4. **Check it** in a prototype with comments: import it, open `?comments-skin=<name>`, and look at the pill, the open panel (all three tabs, replies, a screenshot thumbnail), the comment box, the hover outline, both kinds of pin, the name prompt and the screenshot viewer.
5. **Save it** as `assets/skins/<name>.css`, add it to the table above, and ship it in a Design OS PR so the whole team gets it.
