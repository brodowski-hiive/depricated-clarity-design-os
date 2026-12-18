Known limits and how the layer handles tricky cases. Read when something behaves unexpectedly, or before changing `comments.tsx` or `comments-api.ts`.

## Shortcut

C is taken only when no field has focus, focus isn't in a menu, list, select or grid, no modifier is held, and the key isn't held down or mid-way through an accented character. If a prototype already uses C for its own shortcut, they'll clash: change one.

## Comment mode blocks the page

While comment mode is on, presses and clicks never reach the page. To comment on something that needs a click to appear (a menu, a popover, a modal), press C to leave comment mode, open it, then press C again.

## Modals

- A native `<dialog>` opened with `showModal()` sits above every z-index and freezes the rest of the page. While one is open, the layer moves inside it, and moves back when it closes. Screenshots draw the modal over its dimmed backdrop.
- Library modals (Alloy Dialog and Sheet, which use Radix; Chakra Modal and Drawer) don't close, steal focus or block the panel's scrolling when people use the layer. When the comment box closes, focus goes back to where it was in the modal.
- Esc backs out of commenting first, and only then closes the modal.
- With a modal open, only the modal's own elements get pins. Pins show only in comment mode, so nothing pops in and out while people use the prototype.
- One limit: a `<dialog>` positioned with `transform`, `filter` or `contain` offsets the layer. Center it with `margin: auto` (the default) instead.

## Animations

Moving the layer (into a modal and back) would replay every animation in it. One-off animations are switched off once they've played, and the bursts and flying cards remove themselves on a timer that doesn't restart when the layer re-renders. Keep both if you change `comments.tsx`.

## Pins

Pins show on every variant of the same page. Each comment records the full URL (playground settings included), so the export says which variant the reviewer saw. Pins find their element with a recorded selector, so they can drift when the layout changes; see `references/working-through.md`, Keep pins attached.

## Database

- One database per prototype, created by its first PR preview and shared by every preview link and the merged version, so comments survive updates.
- CI applies D1 migrations only the first time a prototype is deployed. On a prototype that was already live, the database starts empty, so `comments-api.ts` creates its own tables when `prototype_comments` is missing. Keep its `SCHEMA` list in step with `prototype_comments.sql` if either changes. Upgrade migrations (replies, screenshots) on an existing database still need CI's regular deploy on merge.
- Closing a PR **without merging** deletes the prototype and its comments. Export first.

## Data

- Screenshots capture whatever is on screen. Fine for mock data; don't use the layer on a prototype showing real customer data.
- Comments are prototype data in D1. Don't put production user data in them.
- Hiding the export buttons from non-owners is for clarity, not security: anyone with the link can read `/api/comments`.

## Shared link

If the panel says "Saved in this browser only" on the shared link, the comments API isn't reachable, and each reviewer's comments stay in their own browser. Check the API is mounted before the `/api/*` 404 and that the database binding matches `comments-api.ts`.
