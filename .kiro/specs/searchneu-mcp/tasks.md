# Tasks: SearchNEU MCP

Implementation follows this order. Specs and CI land first. The route lands
after that, in one self-contained change under `apps/searchneu`.

## Specs and CI

- [x] 1. Write this requirements, design, and task list
  - EARS acceptance criteria for the endpoint, tools, natural inputs, filters, summaries, pagination, cache, rate limit, safety, and secret-free tests
  - _Requirements: 1–10_
- [x] 2. Write MCP-scoped steering
  - `.kiro/steering/product.md`, `tech.md`, and `structure.md` describe this addition only
  - _Requirements: 9_
- [x] 3. Add `.github/workflows/mcp.yml`
  - Run `pnpm turbo test --filter=@sneu/searchneu` on pull requests to `main`
  - Do not edit `db-migrate-prod.yml`
  - _Requirements: 10_

## Implementation

- [x] 4. Add `mcp-handler`, `@modelcontextprotocol/server`, and `@vercel/firewall` to `apps/searchneu`
  - _Requirements: 1, 8_
- [x] 5. Implement parsing, formatting, clash detection, and the TTL cache
  - 6-digit terms default to part `1`
  - back-to-back meetings are not clashes
  - course lists cache for 10 minutes, sections for 3 minutes, reference lists for 1 hour
  - _Requirements: 3, 5, 7_
- [x] 6. Implement search, filters, and pagination over `CatalogSource`
  - MiniSearch for keywords
  - day and time filters scan at most 80 courses
  - default page size 20, maximum 50
  - _Requirements: 4, 6_
- [x] 7. Register the eight tools and the DAL adapter
  - `list_terms`, `search_courses`, `get_course`, `get_sections`, `compare_courses`, `compare_sections`, `list_subjects`, `list_nupaths`
  - descriptions tell the agent which tool to call next
  - `dal-catalog.ts` is the only file that imports the DAL
  - _Requirements: 2, 9_
- [x] 8. Add the route
  - `createMcpHandler` exported as `GET` and `POST` after the rate-limit guard
  - `runtime = "nodejs"`, `dynamic = "force-dynamic"`
  - rule id `searchneu-mcp`, fail open unless the request is actually limited or blocked
  - _Requirements: 1, 8_
- [x] 9. Test against a mocked catalog
  - no Postgres, Neon, or network
  - source scan forbids tracker, audit, auth, Twilio, and update imports
  - _Requirements: 10_
- [x] 10. Document the endpoint
  - `apps/searchneu/app/api/mcp/README.md`
  - client config, tool reference, rule id, hosting still TBD, AGPL and upstream attribution
  - _Requirements: 8, 9_

## Done when

- [x] 11. `pnpm format`, `pnpm --filter @sneu/searchneu lint`, and `pnpm turbo test --filter=@sneu/searchneu` pass locally
  - _Requirements: 10_
