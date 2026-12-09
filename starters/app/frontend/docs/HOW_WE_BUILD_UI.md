# How we build screens

Read this before any page, component or style change. The aim: every screen looks like it belongs
to the same product, works on a phone, and never leaves the user guessing. `npm test` checks the
rules marked **(test)**.

## 1. The look

Calm, dense, data first. Off-white page, white cards with a thin border, one green brand colour,
big condensed titles (Bebas Neue), small caps labels (DM Mono), body text in Inter. Light by
default, dark from the switch in the menu (or the system setting until the user picks).

**Colours are roles, never paint (test).** Use only these Tailwind names; their values are CSS
variables in `app/globals.css`, one set for light and one for `html.dark`:

| Role | Use for |
|---|---|
| `page` | the background behind everything |
| `surface` | cards, panels, sidebar, dialogs |
| `sunken` | inputs, chips, ghost buttons, table header |
| `line` | borders and dividers |
| `ink` / `muted` / `faint` | main text / secondary text / hints, labels in caps |
| `accent` (`accent-strong`, `accent-ink`) | the brand: primary buttons, active menu item, links; `accent-ink` = text on accent |
| `danger` `success` `warning` `info` | states; as a tint: `bg-danger/10 text-danger` |
| `scrim` | the dark layer behind a drawer or dialog |

Never `bg-zinc-100`, `text-red-600`, `text-white`, hex or `rgb()` in a component, or a colour in
`style={{}}` **(test)**. New brand colour: change `--accent`, `--accent-strong`, `--accent-ink` in
both blocks of `globals.css` and check the text still reads (4.5:1).

## 2. Use the pieces (`components/ui`)

| Need | Piece |
|---|---|
| Page width and padding | `Page` (`width="wide" \| "mid" \| "narrow"`) |
| Title of a page, its main action | `PageHeader` (`eyebrow`, `title`, `description`, `actions`; `hero` for the home page) |
| A card section | `Panel` (`title`, `subtitle`, `icon`, `action`; `flush` for tables) |
| A number with a label | `Stat`, 2–4 in `grid grid-cols-2 gap-3 md:grid-cols-4` |
| Buttons | `Button` `variant`: `primary` (one per screen), `soft`, `ghost`, `danger`, `dangerSolid` (only the final "yes" in a confirm); `busy` while it runs; `size="icon"` needs `aria-label` |
| Form fields | `Field` (label + hint + error) around `Input`, `Select`, `Textarea`; `ErrorText` for the form's server error |
| Lists of rows | `Table`, `Th`, `Td` (`primary` on the name cell, `label` on every other cell) |
| Status words | `Badge` `tone` |
| Filters, sub-views | `Tabs` |
| Loading, error, empty | `LoadingState`, `ErrorState` (with `onRetry`), `EmptyState` (with the next action) |
| A form or detail over the page | `Sheet` |
| "Are you sure?" | `ConfirmDialog`; never `window.confirm`, `alert` or `prompt` **(test)** |
| Icons | `lucide-react`, 16–18 px, `aria-hidden` when next to text |

Missing a piece? Add it to `components/ui` with a test in `tests/ui-components.test.tsx`, then use
it. Do not style the same thing twice in two pages.

## 3. A screen, every time

```tsx
<Page>
  <PageHeader eyebrow="Admin" title="Orders" description="One line on what this screen is for." actions={<Button>New order</Button>} />
  <Panel flush title="All orders" icon={Package}>
    {query.isLoading ? <LoadingState /> : query.isError ? <ErrorState text={errorMessage(query.error)} onRetry={() => query.refetch()} />
      : rows.length === 0 ? <EmptyState title="No orders yet" text="..." action={<Button>New order</Button>} />
      : <Table>...</Table>}
  </Panel>
</Page>
```

- Every page under `app/dashboard` uses `Page` and `PageHeader` **(test)**.
- All four states drawn: loading, error with retry, empty with the next action, data. Never a bare
  "Loading…" or an empty table.
- Create and edit forms open in a `Sheet` from the header button; destructive actions ask with
  `ConfirmDialog` that names the thing and says what happens.
- After an action: close the sheet, invalidate the list query, show the server's message on failure
  (keep what was typed).
- `app/dashboard/users/page.tsx` is the example to copy.

## 4. Phones first

- Build at 360 px wide first, then check 768 and 1280. No sideways scrolling of the page.
- Every tap target at least 44 × 44 px (the pieces already are).
- Tables become cards below 768 px: `Td label="..."` on each cell, one `Td primary`.
- Inputs use 16 px text on phones (no iOS zoom), the right `type`, `inputMode`, `autoComplete`.
- Sheets are bottom sheets on phones; the main action stays in reach.

## 5. Words and access

- Sentence case. Buttons say what they do ("Create user", not "Submit"). Errors say what happened
  and what to do; show the backend's message when it has one.
- Every input has a label; every icon button has `aria-label`; colour always comes with a word
  (badge text, not only a red dot).
- Focus is visible (global outline in `globals.css`); dialogs move focus in and back.

## 6. Before you say done

1. `npm run check` green (types, tests, these rules).
2. Open the page in the running app: phone width (375) and desktop (1280), light and dark.
3. See the loading, empty and error states at least once (stop the API to see the error).
4. Use the flow as each role that can reach it.
