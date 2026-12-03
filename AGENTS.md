<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Project rules

`CLAUDE.md` holds this repository's rules for every coding agent, not only
Claude: SPEC.md as the source of truth, money and date conventions,
security, workflow, branches and tests. Read it in full before changing
anything.

## Web crawlers

Policy for any site this repository deploys: open to search engines, AI
search and answer engines, and AI training (owner decision, 3 December
2026), so the work is found and described correctly. Keep `robots.txt`
allowing all crawlers; do not add AI-bot or training blocks without the
owner's approval. `robots.txt` is a request, not access control: protect
private pages with authentication and never list secret paths in it.
