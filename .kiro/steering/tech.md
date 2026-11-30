# Tech — SearchNEU MCP

Stack for the MCP addition. Do not introduce a new framework, database, or
search engine.

## Runtime

- Next.js App Router route at `apps/searchneu/app/api/mcp/route.ts`.
- `mcp-handler` v2 (`createMcpHandler`) and `@modelcontextprotocol/server` v2.
- Zod 4, already in the app, for tool input schemas.
- Node runtime, `dynamic = "force-dynamic"`. Stateless: no Redis, no session
  header, no SSE session store.
- Package manager is pnpm. Add dependencies only to `apps/searchneu`.

## Data

- Read the catalog DAL in `apps/searchneu/lib/dal`. Do not add queries.
- Term codes passed to the DAL are the 6-digit Banner code plus the part of
  term. A 6-digit input defaults the part to `1`.
- Keyword search uses the MiniSearch already in the app, over the cached
  `getAllCoursesForTerm` list. Do not add ParadeDB or a new search service.
- Cache inside the handler process: 10 minutes for a term's course list, 3
  minutes for sections, 1 hour for terms, subjects, NUpaths, and campuses.

## Rate limit

- `@vercel/firewall` `checkRateLimit` with id `searchneu-mcp`.
- Fail open on throw, timeout, `not-found`, and when the SDK is not configured.
- HTTP 429 when `rateLimited` is true. HTTP 403 when `error` is `blocked`.
- Do not create the firewall rule from CI or from this repo.

## Tests and CI

- `node:test` via the app's `pnpm test` script (`node --test --import tsx`).
- Mock `CatalogSource`. Do not connect to Postgres, Neon, or Banner.
- Pull requests already run format, lint, and `pnpm turbo test` from
  `.github/workflows/ci.yaml`, plus the linear-history check.
- `.github/workflows/mcp.yml` runs `pnpm turbo test --filter=@sneu/searchneu`
  with no secrets. That is the MCP test job.
- `db-migrate-prod.yml` stays as it is. On this fork it can fail for lack of
  `PROD_DATABASE_URL`. Ignore that failure.
- Do not add a Next.js production build to CI for this work. The fork has no
  deployment env, and the unit tests do not need one.

## Safety

Do not import trackers, audits, Twilio, better-auth, session helpers, or the
update route. Do not call Banner on the request path.
