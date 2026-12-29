# Dashboard UI standards

Use the site diary as the first reference for new or changed dashboard tables.
Use the [site diary page map](maps/site-diary/CONTEXT.md) to find where a new
table belongs and how it gets its rows.
Start with the existing table, buttons, inputs, and filter components. Share
layout and interaction across flows. The flow defines the workflow and business
rules. Authorized organization and project settings can determine columns,
labels, and enabled features. Apply the standard to the work at hand and record
any deliberate exception and its reason in the PR.

## Site diary example

This example shows an organization-wide diary. On a project page, the project
comes from the page context and the project selector can be omitted. Show
`Pievienot ierakstu` only where the flow supports it and the user has permission.

```text
Būvdarbu žurnāls                                      [Pievienot ierakstu]
[Meklēt darbus]  [Projekts]  [Periods]  [Statuss]  [Filtri]
[Periods · 21.–27. dec. ×]  [Statuss · Apstiprināts ×]  [Notīrīt filtrus]

Datums ↓       Paveiktais darbs             Darbinieki     Statuss          Darbības
23.12.2026     Veidņu montāža                        3     Apstiprināts       [⋯]
22.12.2026     Stiegrojuma pārbaude                  —     Gaida pārbaudi     [⋯]

1–2 no 2 ierakstiem
```

The [site diary route](../app/dashboard/sites/%5BsiteId%5D/siteDiary/page.tsx)
resolves workspace access and selects the flow. Reuse the
[table primitives](../components/ui/table.tsx),
[filter container](../components/sitediary/DiaryFilterCard.tsx), and
[active filter controls](../components/sitediary/DiaryActiveFilters.tsx) where
they fit. The [Default Construction paginated diary](../components/sitediary/FimaPaginatedDiary.tsx)
and its [tests](../components/sitediary/FimaPaginatedDiary.test.tsx) demonstrate
URL-backed filters, return position, and client-side page loading. The component
keeps its historical `FimaPaginatedDiary` name.

## Tables

| Area | Rule |
| --- | --- |
| Layout | Page title and main action first, then filters, active filters, table, and pagination. Keep page-level actions such as export in the toolbar and row actions in the row. Use existing theme tokens for spacing, text, borders, and statuses. |
| Columns | Put the record identifier or the text the user scans for near the left. Right-align numbers and put units in the column label or values. Use the same locale and date formats across the list and details. A missing worker count is `—`. Use `0` only when explicitly recorded. Render statuses as text even when they have a color. |
| Sorting | Start diary entries newest first with a stable tie-breaker. Give sortable headings a keyboard-operable control and expose the active sort with `aria-sort`. For a paginated dataset, sort the authorized result set before selecting a page. |
| Actions and focus | Put all row actions in a three-dot (`⋯`) menu in the last column. Give the column a visible heading, `Darbības` in Latvian, and give each menu button an accessible name that identifies its row. Record links, links to related data, and selection controls belong in their own cells. Use real buttons and links, include visible focus, and return focus to the originating control when a panel closes. |
| Small screens | Keep the main action and record identity easy to reach. For comparison tables that need horizontal space, scroll inside the table area. Keep row actions reachable without horizontal page scroll. Use the record panel for long text and secondary detail. |
| Related views | When detail and summary views cover the same records, share the applied filters and let users open a summary row's matching records. |
| Pagination and totals | Display the visible row range and total when the API provides it. Preserve filters and sort between pages. Label page subtotals explicitly and calculate full filtered totals across the authorized result set. |

Use a table-shaped loading state on the first read. When refreshing the same
query, keep its rows and focus in place. For a pending new filter combination,
show a loading state or clearly mark the previous results until the new query
finishes. Use distinct empty and failure messages.

| State | Site diary example |
| --- | --- |
| Diary has no records | `Žurnālā vēl nav ierakstu` with `Pievienot ierakstu` if available. |
| Filters return no records | `Nav ierakstu ar šiem filtriem` with `Notīrīt filtrus`. |
| Read failed | `Neizdevās ielādēt ierakstus` with `Mēģināt vēlreiz`. Retry the failed query. |

## Filters

1. **Start with the common choices.** Keep project, period, status, and search
   visible where they matter. Put infrequent filters in `Filtri`. On a small
   screen use one compact panel and keep applied selections near the results.
   Use visible labels and localized values. Give each removable value an
   accessible name such as `Noņemt filtru Statuss: Apstiprināts`.
2. **Make application predictable.** A standalone select applies immediately.
   Debounce live text search after a short pause and let Enter apply it early.
   Use one `Piemērot` action when several fields form a draft, such as a date
   range or an advanced panel. Closing a draft panel cancels unapplied changes.
   Reset all applied filters to the view's defaults with `Notīrīt filtrus`.
3. **Use one applied query.** Put committed filters, sort, and page in the URL.
   Use the same normalized filter values for the client request, cache key,
   server validation, and export. Drop empty values and validate date ranges,
   sort fields, and page bounds. Interpret diary dates in the flow's project
   time zone. Reset to the first page when a new filter or sorting is applied.
4. **Preserve navigation.** Reloading or opening a copied URL restores the
   authorized view. Back and Forward restore earlier committed views. Put
   deliberate changes in history and replace transient or canonicalized search
   state. Restore list scroll and focus after opening a record and coming back.
   For a client-owned list, use Next.js history integration for same-page URL
   changes. [Native History API](https://nextjs.org/docs/app/getting-started/linking-and-navigating#native-history-api)
5. **Keep the result set consistent.** The server handles filters and sort for
   paginated data. Export applies the same authorized filter set and states its
   scope when the action could mean visible rows or all matching rows. Follow
   the [runtime caching rules](runtime.md#client-and-server-data-rules) for
   request counts, invalidation, and late responses.

## Catch AI slop in review

**Omit secondary descriptions by default.** Each text element should name a
control, help the user decide what to do, communicate a consequence, or help
them recover. Put necessary help beside the relevant field or action. For
example, `Būvdarbu žurnāls` can be followed directly by the toolbar. Delete
`Šeit varat pārskatīt un pārvaldīt būvdarbu ierakstus.`

Review the screen and diff for these patterns.

- Repeated titles, helper text that restates a label, and generic text such as
  `Pārvaldiet savus datus vienuviet`.
- Decorative badges, icons on every label, cards inside cards, and several
  equally prominent actions. Keep attention on the data and the next action.
- Vague controls or messages such as `Turpināt`, `Iesniegt`, or `Kaut kas
  nogāja greizi` when a specific verb or recovery action is available.
- Status or controls discoverable only by color or hover, hidden labels,
  and truncation that prevents the user from identifying a record.
- A new wrapper, local design vocabulary, or parallel filter/cache logic where
  an existing component or hook already covers the behavior.

## Acceptance before merging

- On desktop and a narrow phone viewport, find a record, read its status, and
  reach its actions by keyboard as well as pointer.
- Combine two filters, change page, open a record, and go back. Reload or copy
  the URL and confirm the same query. Exercise no results, clear, and retry.
- For a data change, check the visible row, page membership, and affected totals
  after a save. For a fetching change, compare cold and warm request counts and
  make sure an older response cannot overwrite a newer query.
- In the PR, link the reused pattern, report the checks relevant to the change,
  and capture desktop and narrow screenshots for visible layout changes.
