---
name: "design-os-prototype-comments"
description: "Add a comment layer to an ai-prototypes prototype: reviewers press C and click anything to comment (saved with a screenshot) or double-click to heart it, reply and resolve in a draggable panel, and owners export it all as Markdown. Use for \"add comments to my prototype\", \"let stakeholders leave feedback\", \"match the comments to my playground\", \"go through the comments\". Not for: building or sharing the prototype (design-os-prototype), or Figma comments."
---

# Design OS: prototype comments

A prototype gets a reaction only if the reaction comes back to you. Comments in Slack threads lose which screen, which state and which element someone meant. This layer keeps each note on the thing it's about, with a screenshot of what the reviewer saw, in one thread everyone with the link shares.

Install it once per prototype. The person who asked becomes the owner, and only owners see the export buttons, so non-technical reviewers see a simple comment box.

## What reviewers get

- **C** turns comment mode on and off; **Esc** backs out. Hover outlines an element, **↑ / ↓** widen or narrow the pick, **click** opens a comment box, **Enter** posts.
- **Double-click** drops a heart right where they clicked; clicking their own heart takes it back.
- A **pill** at the bottom (♡ hearts · 💬 open comments) opens the **Comments** panel: Open, Resolved and Likes tabs, a box for a general comment about the page, replies, likes on each other's comments, Resolve, and Delete for their own.
- Every comment keeps a **screenshot** of their view with the element outlined.
- The pill and panel **drag** anywhere and stay there.
- **Owners** also see Copy all and Download, which export everything as Markdown.

The full tour, how names work and what's stored: `references/features.md`.

## Rules

1. **Copy the assets unchanged.** `assets/` holds the component, its CSS, the API and the schema. Don't rewrite or "improve" them per prototype; fixes go back into this skill so every prototype gets them.
2. **Never style it with Alloy.** The layer must never look like part of the design. Its look changes only through skins (`references/skins.md`).
3. **Ask who owns it.** Owners see Copy all and Download on the shared link. Usually it's the person asking; add a co-designer or the owning PM if they say so.
4. **Mock data only.** Screenshots capture whatever is on screen. Don't add the layer to a prototype showing real customer data.
5. **Check the shared link,** not just localhost. If the panel says "Saved in this browser only" there, comments aren't shared; fix it before anyone reviews.

## Where you are

- **ai-prototypes:** follow the repo's agent instructions file (`AGENTS.md`, or `CLAUDE.md` where that's what it has) for running commands, branches and PRs. The layer needs the app's Hono worker for its API and a D1 database, both standard there.
- **Anywhere else:** the layer needs a server for shared comments. Without one it still runs, but keeps comments in each reviewer's browser only. Say so, and offer to move the prototype into ai-prototypes (`design-os-prototype`, `references/listing.md`).

## Add comments to a prototype

Follow `references/setup.md`. In short:

1. **Find the app** in ai-prototypes `apps/`. It needs `src/client.tsx` and a Hono `src/index.tsx`.
2. **Copy the assets** (`comments.tsx`, `comments.css`, `comments-api.ts`, and `prototype_comments.sql` as the next migration) and add the `modern-screenshot` package.
3. **Connect a database** if `wrangler.jsonc` has none, regenerate types, and apply the migration locally.
4. **Mount the API** at `/api/comments`, before the `/api/*` 404 and the page route.
5. **Ask who owns it** (Rule 3).
6. **Pick a skin:** match the prototype's playground style if it has one (`references/skins.md`); otherwise the default, without asking.
7. **Render it once** in the root component with `owners`, and the skin if not the default.
8. **Verify in a browser,** where one is available, using the checklist in `references/setup.md`. Type checks pass on a layer that never opens.
9. **Share.** Open or update the PR per the repo's instructions. Once the preview deploys, check the shared link (Rule 5), and give the person the link and one line on what reviewers do: "Press C, click anything to comment, double-click to heart."

If the app already has comments, upgrade it instead (`references/setup.md`, Upgrade).

## Go through the comments

When the person pastes an export or says "go through the comments", follow `references/working-through.md`. In short:

1. **Get them:** a pasted export from an owner's Copy all, or the local database.
2. **Read each with its replies;** a reply often narrows or overrules the original. Resolved comments are done unless the person says otherwise.
3. **Find the element** by its visible text first, the recorded selector only to break ties.
4. **Group and propose:** what you'll change, and what needs a design call. Confirm before making calls the comments don't settle; offer `design-os-design-decisions` for those.
5. **Report back** which comments are done, by section and number, so the owner can resolve them.

Hearts and likes are signal, not tasks.

## Receipt

End every install or upgrade with:

- **Installed:** the app, the files copied, the migration number, and the skin.
- **Owners:** who sees Copy all and Download.
- **Checked:** the verify checklist, passed or what's left, locally and on the shared link.
- **Share line:** the link and the one-line instruction for reviewers.

## Reference files

- `references/features.md`: read when explaining the layer to someone, or when a reviewer asks how something works. The full tour, names, screenshots, what's stored, and props.
- `references/setup.md`: read when adding comments to a prototype or upgrading one. Install steps, the database, props, the verify checklist, and upgrades.
- `references/skins.md`: read when the prototype has a playground style, or the designer wants the comments to look different. The skins, installing one, and making one.
- `references/working-through.md`: read when the person pastes an export or asks to go through the comments.
- `references/limits.md`: read when something behaves unexpectedly: shortcuts, modals, pins drifting, the database on a prototype that was already live, and deleting the PR.
- `assets/comments.tsx`, `assets/comments.css`, `assets/comments-api.ts`: the layer, its look and its API. Copy, don't rewrite.
- `assets/prototype_comments.sql`: the full schema, for a new install. `assets/prototype_comments_replies.sql` and `assets/prototype_comments_screenshots.sql`: only for upgrading an older install.
- `assets/skins/`: one CSS file per skin other than the built-in default.

## Lessons logged

- **Dec 16, 2026 (modals):** The layer sat behind native modal dialogs, and finished animations replayed each time a modal opened → it moves into the open modal, and pins show only in comment mode. Keep both when editing `comments.tsx`.
- **Dec 16, 2026 (deploys):** CI applies D1 migrations only on a prototype's first deploy, so an already-live prototype got an empty database → `comments-api.ts` creates its own tables. Keep its `SCHEMA` in step with `prototype_comments.sql`.
- **Dec 18, 2026 (shortcut):** ⌘C clashed with copying → plain C, ignored while typing, in menus, lists, selects and grids, with modifiers, or when held.
