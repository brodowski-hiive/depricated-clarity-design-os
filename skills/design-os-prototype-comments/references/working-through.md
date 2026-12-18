Working through a prototype's comments: getting them, reading them, and turning them into changes. Read when the person pastes an export or asks to go through the comments.

## Get them

- **Shared prototype:** comments live in the deployed database. Ask the person (an owner) to press **Copy all** on the live prototype and paste the result.
- **Local:** query the database directly, for example `npx wrangler d1 execute DB --local --command "SELECT * FROM prototype_comments WHERE resolved = 0"`. Likes are in `prototype_comment_likes`; replies have a `parent_id`; hearts have `kind = 'heart'`.
- **Screenshots:** each comment with one has a `Screenshot:` link in the export, which opens for anyone signed in to the prototype. Ask the person to paste or attach the ones that matter. Locally, open `http://localhost:<port>/api/comments/<id>/shot` where a browser is available.

## Read them

- The export has **Open**, **Resolved** and **Hearts** sections, each numbered from 1. Work from Open. Treat Resolved as done unless the person asks you to look again.
- Read each comment **with its replies**: a reply often answers, narrows or overrules the original.
- **Hearts and likes are signal, not tasks.** A comment several people liked is something more than one person wants; a much-hearted element is something to keep.
- The `page` and full URL say which variant the reviewer saw, playground settings included.

## Find what each is about

Each comment names the element (`button "Grant discount"`), the page, the viewport and a selector. Find the matching component by its visible text first; use the selector only to break ties. General comments (`General`, selector `@page`) are about the whole screen.

## Act on them

1. **Group** related comments.
2. **Propose:** say which you'll change, and which need a design call. Confirm before making calls the comments don't settle, and offer `design-os-design-decisions` for those.
3. **Change** what was agreed, then check it in the prototype.
4. **Report back** which comments are done, by section and number ("Open 2, 3 and 5"), so the owner can resolve them in the panel.

## Keep pins attached

Comments find their element again with a selector recorded when they were made. If the layout changes, a pin can drift or vanish (the comment stays in the panel). For things reviewers are likely to comment on, add a stable anchor, and the selector stops there:

```tsx
<Card data-comment-id="offer-summary">…</Card>
```
