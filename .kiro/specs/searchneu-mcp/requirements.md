# Requirements: SearchNEU MCP

## Introduction

SearchNEU needs a stateless Streamable HTTP MCP server so an agent can
discover Northeastern courses in conversation and weigh options against each
other. The server lives in this fork of sandboxnu/searchneu (AGPL-3.0) as a
self-contained addition under `apps/searchneu`. Tools read the existing catalog
DAL. They do not call Banner, and they do not expose user data.

Hosting is undecided. The route must run without a published Vercel Firewall
rule and without a production database in CI.

## Requirements

### Requirement 1: Streamable HTTP endpoint

**User Story:** As an MCP client, I want one HTTP endpoint on the SearchNEU app,
so that I can discover and call catalog tools without a separate process.

#### Acceptance Criteria

1. The app shall serve a stateless MCP endpoint at `apps/searchneu/app/api/mcp/route.ts`.
2. The route shall build that endpoint with `createMcpHandler` from `mcp-handler` v2 and export the resulting handler as `GET` and `POST`.
3. The route shall set `runtime` to `nodejs` and `dynamic` to `force-dynamic`.
4. When a client sends a Streamable HTTP MCP request, the handler shall respond without reading or writing session storage.
5. The route shall depend only on packages added to `apps/searchneu`.

### Requirement 2: Catalog tools

**User Story:** As a student using an agent, I want tools that list terms, search
courses, open one course, list its sections, and compare options, so that the
agent can chain lookups without guessing URLs.

#### Acceptance Criteria

1. The server shall register `list_terms`, `search_courses`, `get_course`, `get_sections`, `compare_courses`, `compare_sections`, `list_subjects`, and `list_nupaths`.
2. Each tool description shall say when to call it next, including resolving a term with `list_terms` and resolving filter codes with `list_subjects` and `list_nupaths`.
3. When `get_sections` is called with a CRN, the server shall return that section only.
4. When `get_sections` is called without a CRN, the server shall return every section of the course.
5. The tools shall read the catalog through the existing DAL functions `getTerms`, `getAllCoursesForTerm`, `getCourseByRegister`, `getSectionsByCourseId`, `getSubjects`, `getNupaths`, and `getCampuses`.

### Requirement 3: Natural inputs

**User Story:** As a student, I want to type a course the way I say it, so that
I do not have to know Banner's encoding.

#### Acceptance Criteria

1. When the input is `CS 3000`, `cs3000`, or `CS-3000`, the server shall resolve subject `CS` and course number `3000`.
2. When the input is a 6-digit term code, the server shall use part of term `1`.
3. When the input is a 6-digit term code plus a part (for example `2027301`), the server shall use that part.
4. When the input is a season and year such as `Spring 2027`, the server shall match it to a term name from `getTerms`.
5. When a season matches more than one college, the server shall choose the NEU term (term-code college digit `0`, part `1`) and include the other matches in the response.
6. When the query is only `online` (or `online classes`), the server shall treat it as an online-section filter rather than a title search.
7. When a tool is called without a term, the server shall use the latest NEU term whose part is `1`.

### Requirement 4: Search filters

**User Story:** As a student, I want to narrow a search by subject, NUpath,
campus, honors, open seats, days, and time, so that the agent can drop options
that do not fit.

#### Acceptance Criteria

1. `search_courses` shall filter by subject code, NUpath short code, campus name or code, honors, and open seats.
2. When a days filter is set, a section shall match only if it meets on every requested day.
3. When a time window is set, a section shall match only if every meeting starts and ends inside that window.
4. The online filter shall match a campus or class type whose name contains `online`, case-insensitively.
5. If a day or time filter would require loading sections for more than 80 courses, the server shall scan the first 80 in result order, set `truncated` to true, and tell the caller to narrow the query.
6. Keyword search shall rank course name, register, and number, and shall not require a database full-text extension.

### Requirement 5: Compact summaries and clashes

**User Story:** As a student comparing options, I want a short record of seats,
times, campus, instructor, credits, NUpaths, and prerequisites, so that I can
see a clash without reading a full catalog page.

#### Acceptance Criteria

1. A course summary shall include register, name, credits, NUpath short codes, a readable prerequisite string, open-section counts, campuses, and whether any section is honors.
2. A section summary shall include CRN, instructor, campus, honors, class type, seats remaining and capacity, waitlist remaining and capacity, and meetings as day names plus start and end times.
3. `get_course` shall include the course description. Search and compare results shall omit the long description.
4. `compare_courses` shall return two to six course summaries for one term, aligned on the same fields.
5. `compare_sections` shall return two to eight section summaries and a clash list.
6. When two meetings share a day and their time ranges overlap, `compare_sections` shall report that pair, the shared day, and the overlapping interval.
7. When one meeting ends at the same minute the next starts, the server shall not report a clash.

### Requirement 6: Pagination

**User Story:** As an agent, I want search results in pages, so that a large
term dump does not fill the context window.

#### Acceptance Criteria

1. `search_courses` shall default to page 1 and 20 results.
2. The server shall reject a page size above 50.
3. The response shall include `page`, `pageSize`, and `total`.

### Requirement 7: Caching

**User Story:** As an operator, I want repeated reads of the same term to stay
in the handler, so that a conversation does not re-query the catalog for every
tool call.

#### Acceptance Criteria

1. The handler shall cache `getAllCoursesForTerm` for 10 minutes, keyed by the full term code.
2. The handler shall cache `getSectionsByCourseId` for 3 minutes, keyed by course id.
3. The handler shall cache terms, subjects, NUpaths, and campuses for 1 hour.
4. The cache shall live in the Node process that serves the route. It shall not use Redis or a session store.
5. A cache entry shall not be returned after its TTL.

### Requirement 8: Rate limiting

**User Story:** As an operator, I want a firewall hook that does not take the
endpoint down when hosting is still undecided, so that local and CI calls work
before a Vercel rule exists.

#### Acceptance Criteria

1. The route shall call `@vercel/firewall` `checkRateLimit` with rule id `searchneu-mcp` before handling the MCP request.
2. When `checkRateLimit` reports `rateLimited`, the route shall respond with HTTP 429 and shall not call the tool.
3. When `checkRateLimit` throws, times out, returns `error: "not-found"`, or is running outside a configured Vercel project, the route shall handle the MCP request.
4. When `checkRateLimit` returns `error: "blocked"`, the route shall respond with HTTP 403.
5. The rule id shall be documented next to the endpoint.

### Requirement 9: Safety boundary

**User Story:** As a maintainer, I want the MCP surface to stay read-only and
free of user data, so that it can be reviewed as one upstream PR later.

#### Acceptance Criteria

1. The MCP modules shall not import trackers, audits, auth or session code, Twilio, or `/api/update`.
2. The MCP modules shall not call Banner.
3. The tools shall not accept or return a user id, session, phone number, or tracker.
4. The addition shall keep the repository AGPL-3.0 license and the upstream attribution in place.

### Requirement 10: Tests without a production database

**User Story:** As a reviewer on this fork, I want the MCP tests to run with a
fake catalog, so that CI does not need secrets or a network database.

#### Acceptance Criteria

1. Tests shall exercise parsing, filters, pagination, clash detection, cache expiry, rate-limit failure, and tool results through a mocked catalog or an in-memory catalog.
2. Tests shall not open a network connection to Postgres or Neon.
3. CI shall run those tests on pull requests without `PROD_DATABASE_URL` or any other secret.
4. The production migration workflow shall be left unchanged.
