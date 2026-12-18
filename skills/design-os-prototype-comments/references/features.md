What the comment layer does, for explaining it to people and answering how something works. Read when introducing it to reviewers, or when someone asks what a button does.

## For reviewers

1. **C** turns on comment mode (like Figma's comment tool). C or **Esc** turns it off. Typing a "c" in a field, or in a menu, list, select or grid (where a letter jumps to the matching option), is left alone, and so are ⌘C and Ctrl+C.
2. **Hover:** the element under the cursor is outlined and named (`tab "Claimed"`). **↑** widens the pick to its parent (a whole card or table), **↓** narrows it back.
3. **Click** to comment: an "Add a comment…" box with their avatar and a **Post** button. **Enter** posts, Shift+Enter adds a line. The comment flies into the pill and their avatar pins to the element.
4. **Double-click** to heart the element: a big heart pops and a red ♥ pin stays right where they double-clicked, and keeps its spot on the element when the layout reflows. One heart per person per element. Hovering a heart pin grows it; hovering their own shows a crack, and clicking it takes the heart back with a heartbreak. Clicking someone else's opens the Likes tab.
5. Comment mode stays on for the next comment. While it's on, clicks never reach the page, so nothing opens or navigates by accident. To comment on something that needs a click to appear (a menu, a modal), press C, open it, press C again.
6. **The pill** (♡ hearts · 💬 open comments) opens the **Comments** panel:
   - **Open**, **Resolved** and **Likes** tabs. Likes is read-only: who hearted what.
   - A box at the bottom for a **general comment about the page**, saved with a screenshot of the view. The target button next to it goes back to picking an element.
   - Each comment shows the author's handle, the text, a **screenshot** thumbnail (click for full size, element outlined), the time, likes, **Reply**, **Resolve**, and **Delete** for their own.
   - **Reply** opens a reply box at the bottom; replies sit under the comment behind "View 2 replies", one level deep. Replying to a reply starts with `@name`.
   - Hover a comment to outline its element; click its text to scroll there.
7. **Drag** the pill, or the open panel by its header, out of the way. A short press is still a click. The spot is remembered in that browser.
8. **Modals:** the layer works inside native and library modals (Alloy Dialog and Sheet included). Esc leaves commenting first, and closes the modal only after that.

Anyone can like, reply, resolve or reopen. Only the author can delete; deleting a comment deletes its replies.

## For owners

The paper plane is **Copy all** (Markdown; downloads a `.md` file if the browser blocks the clipboard). The arrow is **Download**. Only owners see them; locally they always show, for testing. The export has an **Open** section, a **Resolved** section and a **Hearts** section. Each comment lists the element, page, author, date, likes, replies, viewport, selector and a screenshot link.

Hiding the buttons is for clarity, not security: anyone with the link can read comments through `/api/comments`.

## Names

- **On a deployed prototype,** Cloudflare Access signs everyone in, so comments are signed with their email automatically, shown as a handle (`jordan.lee`) with an initials avatar. That includes external reviewers added to the app's `access.jsonc`.
- **With no Access identity** (local dev, where the app reports `local@hiive.com`), the first time someone turns comments on they're asked their name once. It's saved in their browser ("Commenting as … · Change") and sent with each request.
- The API uses a typed name only when Access hasn't identified anyone, so nobody can post as someone else on a deployed prototype.

## Screenshots

- Clicking an element starts a screenshot of the view (without the comment layer), with the element outlined. It's saved once they post: about 50 to 150 KB, 1280px wide, in the database.
- General comments get a plain screenshot of the view. Replies and hearts don't take one.
- With a native modal open, the modal is drawn over its dimmed backdrop, as on screen.
- Turn screenshots off with `screenshots={false}`.

## What's stored

Everything lives in the prototype's own D1 database, so everyone with the link sees the same thread, and comments survive new deploys of the same prototype.

- `prototype_comments`: comments, replies (`parent_id`) and hearts (`kind = 'heart'`). A heart's `text` holds where it was dropped, as fractions of the element (`"0.42,0.8"`); older hearts without one sit at the element's corner. General comments use selector `@page` and label `General`.
- `prototype_comment_likes`: likes on comments and replies.
- `prototype_comment_shots`: one JPEG per comment, as a data URL.

If the app has no comments API, the layer falls back to that browser's local storage and says "Saved in this browser only" (no screenshots).

## Props

All optional:

- `owners`: emails that see Copy all and Download. Empty means everyone.
- `skin`: `"instagram"` (the default, built in) or a skin whose CSS is imported. `?comments-skin=<name>` in the URL overrides it, for previewing.
- `screenshots`: `false` to stop saving screenshots.
- `author`: defaults to the email in `window.__PROTOTYPE__`.
- `title`: the export's heading; defaults to the page title.
