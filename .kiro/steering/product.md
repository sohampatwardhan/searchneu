# Product — SearchNEU MCP

This steering file covers the MCP addition only. It is not a brief for the rest
of SearchNEU.

## What this is

SearchNEU is an AGPL-3.0 course catalog and planner for Northeastern
University, forked from sandboxnu/searchneu. The MCP server lets an agent do
the read-only part of that catalog in conversation: find a term, search a
topic, open a course, compare sections, and spot a schedule clash.

The people on the other side of the tools are Northeastern students talking to
an agent, and the agents themselves. The server answers with short, comparable
records, not catalog pages.

## v1 behavior

- Tools: `list_terms`, `search_courses`, `get_course`, `get_sections`,
  `compare_courses`, `compare_sections`, `list_subjects`, `list_nupaths`.
- Inputs a student would actually type: `CS 3000`, `cs3000`, `Spring 2027`, a
  6-digit term code, a keyword, or `online`.
- Filters: subject, NUpath, campus, honors, open seats, days, and a time window.
- Comparisons include seats, waitlist, days and times, campus, instructor,
  credits, NUpaths, and prerequisites. `compare_sections` reports overlapping
  meetings. Back-to-back classes are not clashes.

## Out of scope

- Hosting. The endpoint is in the app; where it runs is a later decision.
- Banner, live seat refresh, and instructor email.
- Accounts, trackers, audits, SMS, and anything that needs a logged-in user.
- Publishing a package, a release, or a Vercel Firewall rule. The rule id
  `searchneu-mcp` is reserved and documented. Until a rule exists, the route
  fails open.

## Attribution

This remains a fork of sandboxnu/searchneu under AGPL-3.0. Do not drop the
upstream attribution or replace the license. The change should stay
self-contained enough to offer upstream later as a single pull request.
