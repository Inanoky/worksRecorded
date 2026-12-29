# Site diary page and table map

Use this map to place a new site diary table or change an existing view. Start
with the user task, the scope of the data, and the meaning of one row. Follow the
[UI table standards](../../ui-standards.md#tables) for layout and interaction.
For a first read, choose the relevant surface below and follow its filters or
totals into the code and tests.

## Customer, flow, and feature

| Concept | What it controls |
| --- | --- |
| Organization | The customer and tenant boundary. `Site.organizationId` scopes a project in the tenant workspace. Authorize the requested project first, then use its organization and project IDs when loading rows or applying changes. [Data model](../../../prisma/schema.prisma) · [Workspace access](../../../components/projects/workspace-access.ts) |
| Flow | The workflow and features resolved for the organization and project. `FlowAssignment` is keyed by organization. Several organizations can use the same flow, with their own data and settings. [Flow assignment](../../../lib/flows/assignments-server.ts) · [Flow resolver](../../../lib/flows/resolve-flow-module-server.ts) |
| Feature and view | An enabled capability, configuration, or view within a flow. Project and organization settings can affect the view. Server-side access checks govern rows and actions. [Workspace capabilities](../../../components/projects/workspace-access.ts) |

Default Construction grew out of the first customer's implementation. Some
of its components, helpers, and endpoints retain `Fima*` or `fima` names. For
example, `/dashboard/all-projects` requires `DEFAULT_CONSTRUCTION` and renders
`FimaPaginatedDiary` when collaboration is enabled for at least one project.
`fimaCollaboration` is a project feature setting. The registry also has a
distinct `FIMA` module key. Determine which path is in use from the resolved
flow and feature settings, and name new shared code after its job, such as
`DiaryEntriesTable` or `DiaryWorkSummaryTable`. [All-projects route](../../../app/dashboard/all-projects/page.tsx) · [Project feature setting](../../../lib/fima/diary-collaboration.ts) · [Frontend registry](../../../components/client-flows/flow-frontend-registry.tsx)

## Find the page you are changing

| Surface | Where to start |
| --- | --- |
| Project diary at `/dashboard/sites/[siteId]/siteDiary` | [Project diary route](../../../app/dashboard/sites/%5BsiteId%5D/siteDiary/page.tsx) gets the authorized workspace and dispatches the resolved flow. The [Default Construction diary entry](../../../flows/default-construction/frontend/DefaultSiteDiaryFlow.tsx) renders the calendar. |
| Project dashboard and retained construction workspace | The [Default Construction dashboard entry](../../../flows/default-construction/frontend/DefaultProductionFlow.tsx) uses [SiteDiaryList](../../../components/sitediary/SiteDiaryList.tsx). The [retained diary](../../../flows/default-construction/frontend/RetainedLimeniDiary.tsx) also renders this list for eligible project workspaces. Confirm which surface owns the requested table before wiring the view. |
| Organization-wide diary at `/dashboard/all-projects` | The [all-projects route](../../../app/dashboard/all-projects/page.tsx) loads the authorized Default Construction view. It renders the paginated diary when collaboration is enabled for at least one project. |

## Follow a filter or a total

**Default Construction, organization-wide diary.** Start with the
[filter schema](../../../lib/fima/diary-filters.ts) and its
[controls](../../../components/sitediary/FimaDiaryFilters.tsx). `review` means
the internal workflow status. `bisStatus` means the BIS status.
[FimaPaginatedDiary](../../../components/sitediary/FimaPaginatedDiary.tsx)
normalizes the URL query for the [page cache](../../../lib/fima/page-cache.ts)
and the [list API](../../../app/api/fima/diary-page/route.ts). The
[page loader](../../../flows/default-construction/backend/fima-diary-page.ts)
and [Excel export](../../../app/api/all-projects/export/route.ts) share
[filter predicates](../../../flows/default-construction/backend/fima-diary-filters.ts).

Verify mixed-project organizations when changing filters. The initial page and
Excel use the organization-scoped predicate. The list API also requires the
project's collaboration flag. This can change the matching rows, for example
with `unassigned`. The project-level FIMA diary uses the same API with
`view=project` and has its own query and cache key in
[SiteDiaryList](../../../components/sitediary/SiteDiaryList.tsx).
[Browser, history, and export-link tests](../../../components/sitediary/FimaPaginatedDiary.test.tsx) ·
[Cache tests](../../../lib/fima/page-cache.test.ts) ·
[API tests](../../../app/api/fima/diary-page/route.test.ts) ·
[Page and count tests](../../../flows/default-construction/backend/fima-diary-page.test.ts) ·
[Query and Excel tests](../../../flows/default-construction/backend/all-projects-diary.test.ts)

**SB Stomme, project diary.** The [project dashboard](../../../app/dashboard/sites/%5BsiteId%5D/dashboard/page.tsx) configures the shared diary for this flow.

| View | What to follow |
| --- | --- |
| **Dienas** | [SiteDiaryList](../../../components/sitediary/SiteDiaryList.tsx) sends the selected query to the [workspace cache](../../../flows/sbstomme-construction/workspace-client.ts) and [workspace API](../../../app/api/sites/%5BsiteId%5D/sbstomme/workspace/route.ts). In the same list, `loadAllFilteredRowsForExport` loads the matching rows for Excel. [API tests](../../../app/api/sites/%5BsiteId%5D/sbstomme/workspace/route.test.ts) · [Filter and export tests](../../../flows/sbstomme-construction/SbStommeLegacyDiary.test.tsx) |
| **Ieraksti** and **Analīze** | [SbStommeWorkAnalysis](../../../flows/sbstomme-construction/SbStommeWorkAnalysis.tsx) shares the filters and applies them to a snapshot from the [analysis action](../../../server/actions/sbstomme-diary-analysis.ts). [Forma 2 mapping](../../../flows/sbstomme-construction/work-diary-analysis-data.ts) supplies the work position and quantities, then [analysis functions](../../../flows/sbstomme-construction/work-diary-analysis.ts) filter, group, and calculate totals. [Acceptance tests](../../../flows/sbstomme-construction/SbStommeWorkAnalysis.acceptance.test.tsx) |

SB Stomme approval roles, report types, shared quantities, and Forma 2 costs
follow the flow's own business rules. For example, two worker rows for a shared
12 m² represent one physical quantity. [SB Stomme acceptance scenarios](../../../flows/sbstomme-construction/README.md)

## Add a table

1. **Define one row.** Write down what it represents, its stable key, its scope
   (one project or an organization), its columns and actions, and its default
   sorting. Decide whether this is a new presentation of diary entries or a
   different row type such as a per-day summary. Reuse an existing table when
   the change is a column, label, filter, or display option it already supports.
2. **Place it with its owner.** Reuse [table primitives](../../../components/ui/table.tsx)
   and [diary filter controls](../../../components/sitediary/DiaryActiveFilters.tsx).
   Keep reusable diary presentation in `components/sitediary/`. Keep business
   rules, flow-only columns, and flow data composition under `flows/<flow-key>/`.
   Attach a standard table to its flow's view. Enable an optional table through
   an organization or project capability that can be used by any eligible
   tenant. Let the view supply rows, applied filters, and allowed actions. Put
   access checks and data retrieval in the existing server layer.
3. **Choose the data source.** Reuse the authorized diary entries or existing
   summary when they have the right semantics. A complete, bounded dataset can
   be filtered locally. For paginated data, run filters and sorting on the
   server before pagination and keep the query and cache scoped to the view.
   Use the same filter semantics for any export and verify its scope explicitly.
   [Runtime and cache rules](../../runtime.md#client-and-server-data-rules)
4. **Wire and verify.** Add the table to the owning surface with its loading,
   empty, and retry states. Verify it with two organizations assigned the same
   flow and projects with the feature enabled and disabled when applicable.
   Exercise direct links, filters, and permitted actions, and confirm each
   organization sees its own records. [Workspace access tests](../../../components/projects/workspace-access.test.ts) · [Standard diary list tests](../../../flows/default-construction/frontend/StandardDiaryList.test.tsx) · [Paginated diary tests](../../../components/sitediary/FimaPaginatedDiary.test.tsx)

**Example.** A new column on `Paveiktie darbi` belongs in the existing entries
table when one row still means one diary entry. A `Darbu apjomu kopsavilkums`
table with one row per work description and unit can use the existing
[Default Construction summary breakdown](../../../flows/default-construction/lib/site-diary-summary.ts).
Use the normalized work description and unit as the row key within that scope.
The table can display `Darbs`, `Mērvienība`, and `Apjoms`, using the summary's
existing quantity totals for the rows. Compose it in the diary view that owns
the selected scope.

## Try it on one task

> Read this map before designing **Darbi pa Forma 2 pozīcijām** in the SB Stomme
> diary. Each row should show a position total and open its matching entries.
> Find the existing grouping and data source, then name the tests for filters,
> totals, and access.

A good answer reaches the `work` grouping in **Analīze**, where linked work
already uses the Forma 2 position ID. It explains whether a work-first grouped
view is enough and checks that opening a group preserves unrelated filters and
that paging its records preserves the new selection's total.
[Grouping and drill-down](../../../flows/sbstomme-construction/SbStommeWorkAnalysis.tsx) · [Acceptance tests](../../../flows/sbstomme-construction/SbStommeWorkAnalysis.acceptance.test.tsx)
