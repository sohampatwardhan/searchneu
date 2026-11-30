# SearchNEU MCP

Stateless Streamable HTTP MCP server for the Northeastern course catalog.
Agents use it to find a term, search a topic, open a course, and compare
sections. It reads the catalog DAL inside this app. It does not call Banner
and it does not expose accounts, trackers, or audits.

This endpoint is part of SearchNEU, a fork of
[sandboxnu/searchneu](https://github.com/sandboxnu/searchneu), licensed under
AGPL-3.0. The license in the repository root applies here. Keep the upstream
attribution.

Hosting is not decided. Nothing in this repo publishes the route. The URLs
below are for a local `turbo dev` server.

## Endpoint

`GET` and `POST` `/api/mcp`

The handler is `createMcpHandler` from `mcp-handler` v2 (`runtime = "nodejs"`,
`dynamic = "force-dynamic"`). There is no session store. `POST` carries
JSON-RPC. `GET` is the same handler, for clients that open the stream that
way. `DELETE` is not implemented.

A request is rate-limited with `@vercel/firewall` `checkRateLimit` before the
MCP handler runs.

| Rule id                                      | `searchneu-mcp`                                                   |
| -------------------------------------------- | ----------------------------------------------------------------- |
| Limited                                      | HTTP 429 `{ "error": "rate_limited", "ruleId": "searchneu-mcp" }` |
| Firewall block                               | HTTP 403 `{ "error": "blocked", "ruleId": "searchneu-mcp" }`      |
| Rule missing, check throws, or not on Vercel | request proceeds                                                  |

Publish a Vercel Firewall rule whose `@vercel/firewall` condition uses the id
`searchneu-mcp` when a host is chosen. This repo does not create that rule
and does not set a request budget. Until the rule exists, the check fails open.

## Client config

Cursor, pointing at a local server:

```json
{
  "mcpServers": {
    "searchneu": {
      "url": "http://localhost:3000/api/mcp"
    }
  }
}
```

A client that asks for a transport type:

```json
{
  "mcpServers": {
    "searchneu": {
      "type": "http",
      "url": "http://localhost:3000/api/mcp"
    }
  }
}
```

Replace the URL when hosting exists. Do not point these examples at
searchneu.com; that host is the upstream app and does not serve this route.

## How to call the tools

1. `list_terms` when the term is missing. A 6-digit code such as `202730`
   means part `1` (`2027301`). `Spring 2027` selects the NEU term. Other
   colleges that share the name come back as `alternatives`. `CPS Spring 2027`
   selects CPS.
2. `list_subjects` and `list_nupaths` before guessing a filter code.
3. `search_courses` for a keyword or filters. Then `get_course` and
   `get_sections` for one result.
4. `compare_courses` for credits, NUpaths, prerequisites, and seats.
5. `compare_sections` before saying two sections fit. Meetings that only touch
   at an endpoint are not a clash.

`CS 3000`, `cs3000`, and `CS-3000` are the same course. A query that is only
`online` (or `online classes`) filters to online sections. `online algorithms`
stays a title search.

Filters on `search_courses`: `subject`, `nupath`, `campus` (name or code),
`honors`, `hasSeats`, `online`, `days`, `startTime`, `endTime`, and
`timeOfDay` (`morning`, `afternoon`, `evening`). `MWF` means the section meets
on Monday, Wednesday, and Friday. A time window must contain every meeting.
Day and time filters load sections for at most 80 courses; `truncated: true`
means the rest were not scanned.

Pages are 1-based. `pageSize` defaults to 20 and cannot exceed 50.

## Tools

| Tool               | Purpose                                                           |
| ------------------ | ----------------------------------------------------------------- |
| `list_terms`       | Terms grouped as `neu`, `cps`, and `law`.                         |
| `search_courses`   | Keyword search plus filters. Compact, paginated course summaries. |
| `get_course`       | One course, including a description trimmed to 600 characters.    |
| `get_sections`     | Sections for one course. Optional `crn`.                          |
| `compare_courses`  | 2–6 courses, same fields, no clash check.                         |
| `compare_sections` | 2–8 `{ course, crn }` pairs and any day/time clashes.             |
| `list_subjects`    | Subject codes for the subject filter.                             |
| `list_nupaths`     | NUpath short codes for the nupath filter.                         |

A course summary includes register, name, credits, NUpath short codes,
prerequisite text, open-section counts, campuses, instructors, and honors.
A section summary includes CRN, instructor, campus, honors, class type, seats
remaining and capacity, waitlist remaining and capacity, and meetings as day
names plus start and end.

Tool errors are `isError` results with a sentence that names the next tool to
call. They are not HTTP errors.

## What this server will not do

- Sign a student in, or read trackers, audits, notifications, or phone numbers.
- Call Banner or `/api/update`.
- Run without the catalog already loaded in the app database. An empty
  database returns empty lists; it does not scrape.
