# Design: SearchNEU MCP

## Overview

A stateless MCP server mounted on the existing Next.js app. Tool handlers call
the catalog DAL through a small adapter, then return compact JSON. Natural
language is parsed in pure functions so tests never open a database.

This design ignores the standalone npm server and the HTTP wrapper described in
[sohampatwardhan/searchneu-mcp#1](https://github.com/sohampatwardhan/searchneu-mcp/issues/1).
Banner is out of v1. The conversational behavior from that issue's comment is
in scope: natural inputs, comparable summaries, and day/time clash checks.

`mcp-handler` 2.x exports `createMcpHandler(initializeServer, options?)`. The
returned function is `(request: Request) => Promise<Response>`. `serverInfo`
lives on `options`. There is no Redis and no session adapter.

## Boundaries

In scope:

- `apps/searchneu/app/api/mcp/route.ts`
- `apps/searchneu/app/api/mcp/README.md`
- `apps/searchneu/lib/mcp/**`
- dependencies added only in `apps/searchneu/package.json`

Out of scope:

- Banner SSB, `get_section_details`, and any scraper call on the request path
- trackers, audits, Twilio, better-auth, sessions, `/api/update`
- new DAL queries, schema changes, and migrations
- deploying, creating Neon or Vercel resources, and publishing a firewall rule
- edits to `db-migrate-prod.yml`

The only DAL imports allowed are `getTerms`, `getAllCoursesForTerm`,
`getCourseByRegister`, `getSectionsByCourseId`, `getSubjects`, `getNupaths`,
and `getCampuses`.

## Layout

```
apps/searchneu/app/api/mcp/route.ts       handler exports
apps/searchneu/app/api/mcp/README.md      client setup and tool reference
apps/searchneu/lib/mcp/catalog.ts         CatalogSource interface
apps/searchneu/lib/mcp/dal-catalog.ts     DAL adapter plus TTL cache
apps/searchneu/lib/mcp/parse.ts           term, course, day, and time parsing
apps/searchneu/lib/mcp/format.ts          summaries and prerequisite text
apps/searchneu/lib/mcp/search.ts          MiniSearch, filters, pagination
apps/searchneu/lib/mcp/clash.ts           day/time overlap
apps/searchneu/lib/mcp/cache.ts           process-local TTL map
apps/searchneu/lib/mcp/rate-limit.ts      checkRateLimit, fail open
apps/searchneu/lib/mcp/server.ts          tool registration
apps/searchneu/lib/mcp/*.test.ts          mocked catalog
```

`dal-catalog.ts` is the only MCP file that imports `@/lib/dal/*`. Everything
else takes a `CatalogSource`, so unit tests never load `server-only` or the
database client.

## Route

```ts
const mcp = createMcpHandler(register, {
  serverInfo: { name: "searchneu", version: "<app version>" },
  instructions: "<when to chain each tool>",
});

async function handler(request: Request) {
  const denied = await guardMcpRequest(request);
  if (denied) return denied;
  return mcp(request);
}

export { handler as GET, handler as POST };
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
```

`GET` and `POST` are the `createMcpHandler` function wrapped only so
`checkRateLimit` can see the `Request`. The MCP handler itself stays
stateless. `DELETE` is not exported; the protocol's session shutdown is a
no-op on a stateless server.

Server instructions tell the client to:

1. Call `list_terms` when the term is missing or ambiguous.
2. Call `list_subjects` and `list_nupaths` before guessing filter codes.
3. Call `search_courses` for a topic, then `get_course` and `get_sections`.
4. Call `compare_courses` for credits, NUpaths, prerequisites, and seat counts.
5. Call `compare_sections` before claiming two sections fit in one schedule.

## CatalogSource

```ts
interface CatalogSource {
  getTerms(): Promise<GroupedTerms>;
  getAllCoursesForTerm(termCode: string): Promise<CourseSearchResult[]>;
  getCourseByRegister(
    term: string,
    subjectCode: string,
    courseNumber: string,
  ): Promise<Course | undefined>;
  getSectionsByCourseId(courseId: number): Promise<Section[]>;
  getSubjects(): Promise<Subject[]>;
  getNupaths(): Promise<Nupath[]>;
  getCampuses(): Promise<Campus[]>;
}
```

The DAL adapter passes the full term code through. Existing DAL functions
split it with `substring(0, 6)` and `substring(6)`, so a 6-digit code must be
normalized to part `1` before the call (`202730` becomes `2027301`).

`getAllCoursesForTerm` does not include meeting times or the course
description. Day and time filters load sections with `getSectionsByCourseId`.
Description is loaded with `getCourseByRegister` from `get_course` and
`compare_courses`.

The search row's `faculty` column is typed as `string` but the SQL aggregates
with `array_agg`. The formatter shall accept either a string or a string array.

## Parsing

Term:

| Input             | Result                                                                                   |
| ----------------- | ---------------------------------------------------------------------------------------- |
| `202730`          | `202730` + part `1`                                                                      |
| `2027301`         | term `202730`, part `1`                                                                  |
| `202730-2`        | term `202730`, part `2`                                                                  |
| `Spring 2027`     | case-insensitive match on `Term.name`, ignoring `semester`, `quarter`, and `(view only)` |
| `CPS Spring 2027` | same match, college hint `cps`                                                           |

College digit of the 6-character code: `0` NEU, `4` or `5` CPS, `2` or `8`
Law. This matches `getTerms`. When several rows match, prefer part `1` and
college digit `0`, and list the others as `alternatives`. An unknown term is a
tool error that names `list_terms`.

Course reference: a subject of 2 to 4 letters and a course number of 3 to 5
letters or digits, with an optional space or hyphen. `cs3000` becomes
`CS` / `3000`.

Days use the catalog encoding (0 Sunday through 6 Saturday). A compact token
`[MTWRFSU]+` maps M T W R F S U onto Monday through Saturday and Sunday.
Separated names (`Mon`, `Thursday`, `Th`) and numbers are also accepted. The
filter matches a section only when every requested day appears on some meeting.

Times accept HHMM numbers and strings such as `9:30`, `2:00 PM`, and `14:30`.
Named windows: `morning` 08:00–12:00, `afternoon` 12:00–17:00, `evening`
17:00–22:00. A section matches when every meeting lies inside the window.
Back-to-back meetings (one ends at the minute the next starts) do not overlap.

`online` as the whole query, or `online classes` / `online only`, sets the
online filter and clears the keyword. The word is not stripped out of a longer
title such as `online algorithms`.

Omitted term: the NEU row with part `1` and the greatest term code.

## Search

`search_courses` loads the cached course list for the term and ranks it with
MiniSearch, using the same field boosts as `use-catalog-search` (register, then
name, then faculty; prefix and fuzzy). An empty keyword returns every course
ordered by name.

Course-level filters, applied before section loads:

- subject code, case-insensitive
- every requested NUpath short code must be present
- campus name or code on any section, case-insensitive
- `honors: true` keeps courses that have an honors section
- `hasSeats: true` keeps courses with `sectionsWithSeats > 0`
- online matches campus or class type containing `online`

Day and time filters then load sections, at most 80 courses in the current
order, eight at a time. A course stays if any section matches. The response
sets `truncated: true` when matching courses were left unscanned. An unknown
campus, subject, or NUpath is a tool error that lists the legal values from
the reference data.

Pagination happens after filtering. `page` defaults to 1, `pageSize` defaults
to 20, and `pageSize` above 50 is a tool error. The page is 1-based.

## Summaries

Course summary fields: `id`, `register`, `name`, `subject`, `courseNumber`,
`credits` (`"4"` or `"1-4"`), `nupaths` (short codes), `prereqs` and `coreqs`
as readable strings, `sectionsWithSeats`, `totalSections`, `campuses`,
`instructors`, `honors`. `get_course` adds `description` trimmed to 600
characters.

Prerequisite text walks the scraper `Requisite` tree: a course is
`CS 2500`, a test is its name and score, `and` / `or` groups are
parenthesized, and `{}` is `none`.

Section summary fields: `crn`, `instructor`, `campus`, `honors`, `classType`,
`seats: { remaining, capacity }`, `waitlist: { remaining, capacity }`, and
`meetings: [{ days, start, end, where }]`. Days render as `Mon Tue Wed Thu Fri
Sat Sun`. Times render in 12-hour form. `where` is the building and room, or
omitted when the section has no room.

`compare_courses` accepts 2 to 6 course references in one term and returns
those course summaries plus a note that clashes come from `compare_sections`.
`compare_sections` accepts 2 to 8 `{ course, crn }` pairs. Each clash names
both CRNs, the shared day, and the overlapping start and end.

Tool failures return `isError: true` and a short text payload that names the
next tool to call. They do not throw, so the MCP session stays usable.

## Cache

`lib/mcp/cache.ts` is a `Map` of `{ value, expires }` with an injectable clock.

| Key                                        | TTL        |
| ------------------------------------------ | ---------- |
| `courses:<termCode>`                       | 10 minutes |
| `sections:<courseId>`                      | 3 minutes  |
| `terms`, `subjects`, `nupaths`, `campuses` | 1 hour     |

The adapter caches at the `CatalogSource` boundary. React `cache()` on the DAL
is per request and is not the MCP cache. The map is process-local: serverless
instances do not share it, and that is acceptable for v1.

## Rate limit

Rule id: `searchneu-mcp`.

`guardMcpRequest` calls `checkRateLimit("searchneu-mcp", { request, timeout: 1000 })`.

| Outcome                                           | Behavior                                                            |
| ------------------------------------------------- | ------------------------------------------------------------------- |
| `rateLimited: true`                               | HTTP 429, body `{ error: "rate_limited", ruleId: "searchneu-mcp" }` |
| `error: "blocked"`                                | HTTP 403                                                            |
| `error: "not-found"`                              | fail open                                                           |
| throw, including timeout                          | fail open                                                           |
| non-production, where the SDK returns not limited | request proceeds                                                    |

The firewall rule is not created by this change. Until hosting is chosen and
someone publishes a `@vercel/firewall` rule with this id, every check fails
open. The README states that.

## Dependencies

Add to `apps/searchneu` only:

- `mcp-handler` ^2
- `@modelcontextprotocol/server` ^2
- `@vercel/firewall`

Zod 4 and MiniSearch are already dependencies. Do not add Redis, an MCP auth
wrapper, or a Banner client.

## Testing

Tests use `node:test` and a hand-written `CatalogSource`. They cover:

- term and course parsing, including `cs3000`, a 6-digit code, and `Spring 2027`
- NEU as the default when colleges collide, and the latest NEU term when the term is omitted
- subject, NUpath, campus, honors, seats, online, days, time window, and the 80-course scan cap
- pagination defaults and the page-size ceiling
- clash and back-to-back non-clash
- cache hit, expiry, and distinct keys per term
- rate-limit 429, 403 on `blocked`, and fail-open on throw and `not-found`
- tool handlers for each registered name, including an unknown course and a CRN filter
- a source scan of `lib/mcp` and `app/api/mcp` that rejects imports of trackers, audits, Twilio, auth, and update routes

No test imports `dal-catalog.ts` or talks to Postgres. CI runs
`pnpm turbo test --filter=@sneu/searchneu`, which builds workspace packages
with `tsc` and does not need a database URL.

## CI

| Workflow                                | Role on this fork                                                                                                                            |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `.github/workflows/ci.yaml`             | Format, lint, and `pnpm turbo test` on pull requests to `main`. Lint may receive `TURBO_TOKEN` / `TURBO_TEAM`; tests must pass without them. |
| `.github/workflows/checks.yml`          | Linear history.                                                                                                                              |
| `.github/workflows/mcp.yml`             | `pnpm turbo test --filter=@sneu/searchneu`. Explicit home for the MCP tests. No secrets and no database.                                     |
| `.github/workflows/db-migrate-prod.yml` | Unchanged. A failure here means the fork has no `PROD_DATABASE_URL` or production environment. It is not a merge gate.                       |

`ci.yaml` does not typecheck or build the Next.js app. A production `next build`
is not added: it can require deployment env this fork does not have, and the
MCP tests do not need it. The merge gate for these pull requests is format,
lint, the existing test job, linear history, and the MCP test job.

## License

New files are part of the AGPL-3.0 work. Do not remove or rewrite `LICENSE`,
and do not drop the upstream project attribution from the README or the MCP
docs. The MCP README points at sandboxnu/searchneu as the upstream project.
