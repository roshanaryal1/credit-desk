# Credit Desk design standard

This is the current visual and interaction standard for the workspace and the
public page. It does not imply the product is ready for real financial data.
Source: tokens in `app/globals.css`, navigation in `lib/navigation.ts` and
`components/nav.tsx`, public page in `app/welcome/` and `components/landing/`.

## Position

A credit desk is a place where people check records and make decisions they have
to defend later. The interface earns trust through correct numbers, evidence one
click away and plain words. Decoration that carries no information is left out.

## Colour

| Role | Light | Dark | Use |
| --- | --- | --- | --- |
| Background | `#f5f5f7` | `#0c0c0e` | Page canvas |
| Card | `#ffffff` | `#161618` | Records, tables and panels |
| Foreground | `#1a1a1e` | `#f4f4f6` | Primary text |
| Muted foreground | `#62626a` | `#a1a1aa` | Secondary text and metadata |
| Border | `#e2e2e7` | `#2a2a2f` | Hairlines |
| Primary | `#0060c7` | `#5aa7ff` | The one accent: main action, links, selection |
| Severity high | `#c9281c` | `#dd4b45` | High severity marks only |
| Severity medium | `#c98200` | `#c28d2a` | Medium severity marks only |
| Clear | `#17693a` | `#7bd49b` | Passed, approved, matching |

Severity and status colours always come with text. They are never used as
decoration. New colours need a contrast check in both themes.

## Type

Geist for everything, with tabular figures for money, dates and counts. Geist
Mono is for checksums only. Hierarchy comes from size, weight and tracking.
Labels are in sentence case. There are no small labels above headings.

## Surfaces and motion

- Records sit on `surface` cards with a hairline border. Related figures share
  one card divided by hairlines, not a row of separate cards.
- The top bar and sidebar stay in place while records scroll.
- Motion answers an action or shows what changed. Nothing animates just because
  it entered the screen. Reduced-motion settings remove movement.

## Workspace rules

1. Each screen starts with what needs a person, then supporting detail.
2. Every financial value has a business date in view. The top bar shows it.
3. Money is right aligned in tables, formatted at the edge from integer cents.
4. Headroom is never presented as money available to draw.
5. Every figure that can be opened links to the records behind it.
6. If a source has no value, say so. Do not fill the gap or invent movement.
7. The agent's output is shown with its citations. In shadow mode the server
   withholds it until a decision is saved.
8. Loading, empty, error, stale and read-only states each have their own words.

## Public page rules

1. It tells one story, using one invoice from the demo book.
2. Every figure is pinned to the generated book by `tests/landing/story.test.ts`.
3. No invented customers, quotes, prices, results or contact details.
4. It states that the companies and decisions are fictional.
5. It shows the agent's answer for the story invoice, so the demo opens on a
   different one. A decision there is still made without seeing the answer.
6. Paper records are white with square corners in both themes. The product keeps
   its rounded surfaces. This separates what the lender receives from what
   Credit Desk adds.
7. The pinned scene is decorative and hidden from assistive technology. The text
   beside it states every figure. Narrow screens show the same records inline.
8. Sign-in is a link in the header. Demo roles are at the end.

The product image on the page comes from `scripts/capture-product-screens.mjs`.
Run it again after changing the review screen.

## Accessibility

- WCAG 2.2 AA contrast in both themes, visible focus, semantic landmarks.
- Works from 320px to 1920px with no sideways page scroll. Wide tables scroll in
  their own labelled, focusable region.
- Everything works from the keyboard, including the command menu, the review
  list and both date controls.

## Before merging a visual change

- [ ] Real screenshots at 390px and 1440px, light and dark
- [ ] `scripts/review-ui-smoke.mjs` and `scripts/review-responsive-layouts.mjs`
- [ ] Keyboard-only pass through the changed screens
- [ ] Empty and high-risk cases checked
- [ ] Linked counts and amounts agree with the queries behind them
