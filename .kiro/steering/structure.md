# Structure — SearchNEU MCP

Where the MCP code goes, and what to leave alone.

## Files

| Path                                    | Role                                                                |
| --------------------------------------- | ------------------------------------------------------------------- |
| `apps/searchneu/app/api/mcp/route.ts`   | `GET` and `POST` from `createMcpHandler`, plus the rate-limit guard |
| `apps/searchneu/app/api/mcp/README.md`  | Endpoint usage, client config, tools, rule id, hosting TBD          |
| `apps/searchneu/lib/mcp/catalog.ts`     | `CatalogSource` interface                                           |
| `apps/searchneu/lib/mcp/dal-catalog.ts` | Only file that imports `@/lib/dal/*`                                |
| `apps/searchneu/lib/mcp/parse.ts`       | Natural term, course, day, and time inputs                          |
| `apps/searchneu/lib/mcp/format.ts`      | Compact summaries and prerequisite text                             |
| `apps/searchneu/lib/mcp/search.ts`      | Filter, rank, paginate                                              |
| `apps/searchneu/lib/mcp/clash.ts`       | Meeting overlap                                                     |
| `apps/searchneu/lib/mcp/cache.ts`       | Process-local TTL map                                               |
| `apps/searchneu/lib/mcp/rate-limit.ts`  | `searchneu-mcp` guard                                               |
| `apps/searchneu/lib/mcp/server.ts`      | Tool registration                                                   |
| `apps/searchneu/lib/mcp/*.test.ts`      | Mocked catalog                                                      |
| `.kiro/specs/searchneu-mcp/`            | Requirements, design, tasks                                         |
| `.github/workflows/mcp.yml`             | Secret-free test job for the app suite                              |

## DAL surface

Import only these functions, and only from `dal-catalog.ts`:

- `getTerms` from `@/lib/dal/terms`
- `getAllCoursesForTerm` from `@/lib/dal/catalog-courses`
- `getCourseByRegister` from `@/lib/dal/courses`
- `getSectionsByCourseId` from `@/lib/dal/sections`
- `getSubjects` from `@/lib/dal/subjects`
- `getNupaths` from `@/lib/dal/nupaths`
- `getCampuses` from `@/lib/dal/campuses`

Do not import `@/lib/dal/trackers`, `@/lib/dal/audits`, `@/lib/dal/rooms`, or
the graduate audit helpers. Do not add a DAL function to filter meetings in
SQL. Day and time filters load sections through `getSectionsByCourseId` and
stop after 80 courses.

## Patterns

- Tool handlers take a `CatalogSource`. Tests pass a fake.
- Return JSON text from tools. On a user error, return `isError: true` with a
  sentence that names the next tool. Do not throw that error out of the tool.
- Keep the route thin. Parsing and comparison do not import Next.js.
- Match the app's existing style: TypeScript, Prettier, the shared ESLint
  config, `node:test`. Do not add a new test runner.

## Leave in place

- `LICENSE` (AGPL-3.0) and upstream attribution.
- `.github/workflows/ci.yaml`, `.github/workflows/checks.yml`, and
  `.github/workflows/db-migrate-prod.yml`.
- Catalog UI, scheduler, auth, and notifications. This addition does not
  change their behavior.
