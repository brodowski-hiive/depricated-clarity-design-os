Installing the comment layer in an ai-prototypes app, verifying it, and upgrading an older install. Read when adding comments to a prototype or updating one that has them.

Follow the repo's agent instructions file for running commands; run them yourself rather than asking the person to.

## Files

Copy from this skill's `assets/`, unchanged:

| Asset | Copy to |
|---|---|
| `comments.tsx` | `apps/<app>/src/components/comments.tsx` |
| `comments.css` | `apps/<app>/src/components/comments.css` |
| `comments-api.ts` | `apps/<app>/src/comments-api.ts` |
| `prototype_comments.sql` | `apps/<app>/migrations/<NNNN>_prototype_comments.sql`, the next free number (`0001` if there's no `migrations/` folder) |
| `skins/<skin>.css` | only for a skin other than the default: `apps/<app>/src/components/comment-skins/<skin>.css` |

## Install

1. **Find the app.** Usually the one the person is working in. It needs a React client (`src/client.tsx`) and a Hono worker (`src/index.tsx`). React 18 or 19, Alloy or Chakra; the layer has no dependencies of its own beyond the screenshot package.

2. **Copy the files** above, then add the screenshot package from the repo root:

   ```bash
   pnpm --filter "./apps/<app>" add modern-screenshot
   ```

3. **Connect a database** if `wrangler.jsonc` has no `d1_databases`:

   ```jsonc
   "d1_databases": [
     {
       "binding": "DB",
       "database_name": "prototype-<app>-db",
       "database_id": "TODO: created automatically by CI on first deploy",
       "migrations_dir": "migrations",
     },
   ],
   ```

   If it already has one under a different binding name, change `c.env.DB` in `comments-api.ts` to match. Then regenerate types (`pnpm types`) and apply the migration locally (`npx wrangler d1 migrations apply DB --local`).

4. **Mount the API** in `src/index.tsx`, after the other `/api/*` routes and before the `/api/*` 404 and the `*` page route:

   ```ts
   import { commentsApi } from "./comments-api";

   app.route("/api/comments", commentsApi(caller));
   ```

   `caller` is the scaffold's helper that returns the signed-in email.

5. **Ask who owns it.** Which emails should see Copy all and Download on the shared link? Usually the person asking; use their company email if they say "just me".

6. **Pick a skin** (`references/skins.md`). Match the playground style if the prototype has one; otherwise use the default without asking.

7. **Render it once** in the root component (usually `src/components/app.tsx`). It portals itself onto the page, so placement doesn't matter:

   ```tsx
   import { PrototypeComments } from "./comments";
   // only for a skin other than the default:
   import "./comment-skins/dopetycoon.css";

   <PrototypeComments owners={["owner@hiive.com"]} skin="dopetycoon" />
   ```

   Other props: `references/features.md`, Props.

8. **Verify** (below), then share.

## Verify

Type checks and builds pass on a layer that never opens, so check it in a browser where one is available. Locally:

- [ ] The ♡ / 💬 pill shows at the bottom.
- [ ] C turns comment mode on (the first time, the name prompt appears once). Typing a "c" in a field doesn't.
- [ ] Hovering outlines elements; clicking opens the comment box and does not trigger the page underneath.
- [ ] Enter posts: the count goes up and an avatar pin appears.
- [ ] Double-click shows the heart burst and a ♥ pin where you clicked; clicking your own pin removes it.
- [ ] A reload keeps everything, and there's no "Saved in this browser only" note.
- [ ] Liking a comment turns its heart red; Reply posts under the comment; a general comment posts from the panel's bottom box.
- [ ] A posted comment shows a screenshot thumbnail that opens full size with the element outlined.
- [ ] Resolve moves it to Resolved; the Likes tab lists hearts.
- [ ] Dragging the pill moves it without opening the panel.
- [ ] If the prototype has a modal: open it, press C, comment on something inside it. Opening and closing it again pops nothing.
- [ ] The skin, if any, is applied.
- [ ] The console has no errors.

On the shared link, once the preview deploys: post a test comment, reload, and check it's still there with no "Saved in this browser only" note. Delete the test comment.

## Upgrade

To bring an app with an older comment layer up to date:

1. Copy `comments.tsx`, `comments.css` and `comments-api.ts` over the old ones (and the skin file, if it uses one).
2. Check its `migrations/` folder. Add `prototype_comments_replies.sql` if no migration adds `parent_id`, and `prototype_comments_screenshots.sql` if none creates `prototype_comment_shots`, each as the next number. Apply them locally.
3. Add `modern-screenshot` if it isn't installed.
4. Verify as above.

The upgrade migrations run on the shared database when the PR merges (see `references/limits.md`, Database).
