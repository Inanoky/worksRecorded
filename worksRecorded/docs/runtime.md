# Application runtime and caching

Repository baseline reviewed on 2026-12-28. Use this guide when choosing where
dashboard work runs, how often it calls the server, or what deployment limits
it needs. Apply the [UI standards](ui-standards.md) to the user-facing result.

## Runtime map

| Layer | Repository baseline | Source |
| --- | --- | --- |
| Browser and app | Next.js 16 App Router, React 19, and next-intl. Routes resolve authorized workspace and flow context. Client components manage interaction and can request scoped data. | [Dependencies](../package.json), [site diary route](../app/dashboard/sites/%5BsiteId%5D/siteDiary/page.tsx) |
| Hosting and functions | Vercel deploys the app. Node-dependent handlers can declare `runtime = "nodejs"`. UploadThing declares `maxDuration = 800`, the diary feedback cron declares `300`, and the SB Stomme weekly PDF declares `60`, all in seconds. These are source settings for those routes. | [Vercel configuration](../vercel.json), [upload route](../app/api/uploadthing/route.ts), [diary feedback cron](../app/api/cron/construction-diary-feedback/route.ts), [weekly PDF route](../app/api/sites/%5BsiteId%5D/sbstomme/reports/client-weekly/pdf/route.ts) |
| Auth and scope | Kinde authenticates dashboard users. Server code resolves organization and project access. `FlowAssignment` selects the organization flow and runtime context supplies organization and site IDs. Recheck access for each read, mutation, and export. | [Flow rules](../flows/README.md), [FIMA read route](../app/api/fima/diary-page/route.ts) |
| Database | Supabase Postgres and Prisma 6. The migration runbook documents one production database. Use the shared Prisma client and keep tenant scope, filters, sorting, and page bounds in the database query. | [Prisma client](../lib/utils/db.ts), [schema](../prisma/schema.prisma), [migration runbook](../DATABASE_MIGRATIONS.md) |
| Files | UploadThing defines per-endpoint file types, sizes, and counts. SB Stomme diary photos have a 16 MB per-file limit. Reuse the upload flow and keep list responses to row data and media references. | [Upload configuration](../app/api/uploadthing/core.ts), [diary photo limit](../flows/sbstomme-construction/diary-photo-upload-input.ts) |
| Jobs and integrations | Vercel schedules cron routes, and the Next.js config enables Workflow. WhatsApp Cloud API enters through the Meta webhook. Dashboard AI uses `/api/ai/chat`. Use an existing workflow or worker for retryable background work when it fits the integration. | [Next.js config](../next.config.ts), [webhook routing](whatsapp-webhook-routing.md), [dashboard AI route](../app/api/ai/chat/route.ts), [browser sync worker](../workers/whatsapp-browser-sync/README.md) |

## Deployment settings to verify

These live values remain **unverified**. Check the target deployment or service
before using one as a design assumption. Record the environment, value, source,
and date when a task verifies it. Record configuration names without credentials
or connection strings.

| Setting | Where to verify | Design decision it affects |
| --- | --- | --- |
| Production and preview Node versions, function regions, and Fluid compute | Vercel project settings and the target deployment. Inspect a representative function's runtime and deployed region. | Runtime compatibility and proximity to Postgres. |
| Effective duration, memory, and request/response size limits | Vercel deployed function settings plus the current plan and runtime limits. Check route-level overrides. | Whether PDF, import, AI, or upload work fits a request. |
| Supabase region, runtime connection mode, and connection budget | Supabase project settings and the runtime connection configuration. Check pooled versus direct connection mode without copying the URL. | Database latency and concurrency during function bursts or migrations. |
| Preview database, storage, and outbound integrations | Compare Vercel preview and production environment scopes and their provider targets. Confirm the preview target before any write, upload, or real outbound call. | Whether a preview scenario is safe to exercise with test data. |

A route's `maxDuration` expresses its configured allowance. Use the effective
deployment settings and provider limits to plan execution. For example,
`vercel inspect <deployment-url> --json` can show the deployed function
configuration. Vercel documents a 4.5 MB default request body limit and a
4.5 MB limit for non-streamed responses. Check the effective request limit
before changing uploads. Use the existing direct upload path for diary photos.
Keep records and job progress in durable storage across invocations. Cron and
webhook handlers should account for retries and overlapping work when they
write data.
[Vercel function configuration](https://vercel.com/docs/functions/configuring-functions) · [Vercel function limits](https://vercel.com/docs/functions/limitations) · [Supabase connection modes](https://supabase.com/docs/guides/database/connecting-to-postgres)

## Client and server data rules

**Use the browser for interaction and reuse. Keep authority on the server.**

1. **Choose the cheapest correct read.** Use client state for controls and
   filter or sort locally when the complete authorized dataset is already
   loaded and bounded. For large or growing tables, send one validated list
   query and apply filters and sort before pagination. Select the fields the
   table actually shows. Fetch detail or media on demand.
2. **Avoid duplicate requests.** Seed the client cache from initial server data
   when the route already fetched that exact query. Use the existing feature
   cache and coalesce concurrent reads of the same key. As a starting target,
   use zero list reads for a fresh cache hit and one list read per committed
   uncached query. A browser request to a server endpoint still runs server
   work. Check request counts before claiming an improvement.
3. **Scope and bound the cache.** Use normalized query and page plus an
   authorized scope containing user, organization, project or dataset, flow,
   and access context. Include locale if it changes the response. Default to
   bounded in-memory caching for new interactive lists. Define freshness and
   maximum retention together. Persistent snapshots need a version, scoped
   restore checks, and eviction. Clear cached data on logout, identity or
   access changes, and when the server reports denied access. Render a new
   scope only after authorization. Keep private responses out of shared caches.
4. **Revalidate the requested view.** Show a fresh matching cache entry
   immediately. When the data can tolerate brief staleness, keep the same
   authorized query visible during background revalidation. Use an existing
   ETag or revision scheme when available. Cancel superseded work where
   possible and guard against late responses overwriting the current query or
   restoring invalidated data. Use an inline retry for a failed refresh. Choose
   the stale window based on who can change the data and what decisions depend
   on it.
5. **Reconcile writes.** Validate permissions, input, and business rules on the
   server. After a successful write, use the confirmed response to patch a
   cached row where membership and ordering are known. Invalidate affected
   query variants and dependent summaries when they may have changed. A diary
   edit that changes the work or day can affect both the journal query and
   Forma 2 totals. Preserve the active filters, page, and focus while refreshing
   them. Use server-confirmed state for approvals and other consequential actions.

The Default Construction paginated diary uses a bounded page cache under
`lib/fima/`, with a 10-entry and 60-second default, request deduplication, and
invalidation on save. Its expired pages are fetched again on demand. The SB
Stomme workspace client is an existing example of
scope-aware persisted snapshots and ETag-based section revalidation. Extend the
cache that owns the data before introducing another one.
[FIMA cache](../lib/fima/page-cache.ts) · [FIMA diary tests](../components/sitediary/FimaPaginatedDiary.test.tsx) · [SB Stomme workspace client](../flows/sbstomme-construction/workspace-client.ts) · [SB Stomme snapshot storage](../flows/sbstomme-construction/workspace-disk.ts)

## Measure changes

- For a diary change, measure time until usable rows and count app requests
  during first open, a committed filter change, and a return to a cached view.
  Check data freshness after a save and switch between authorized projects.
- Use the existing read-only Playwright performance journey for deployed
  measurements. Compare the same project, account, and scenario under cold and
  warm conditions. Report P75, response bytes, and API or route request counts.
  Use the browser waterfall, `Server-Timing` where present, and `[perf]` logs to
  distinguish navigation, function time, database work, and upstream calls.
- When changing database structure or indexes, follow the existing migration
  runbook and verify the actual production deployment after an approved rollout.
  [Performance runs and commands](../test/e2e/performance/README.md) · [Performance logger](../lib/observability/perf.ts) · [Migration runbook](../DATABASE_MIGRATIONS.md)
