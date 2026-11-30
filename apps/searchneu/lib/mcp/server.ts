import { createMcpHandler } from "mcp-handler";
import { z } from "zod";
import type { Course, Section } from "@/lib/catalog/types";
import type { CatalogSource } from "./catalog";
import { findClashes } from "./clash";
import {
  summarizeDetailedCourse,
  summarizeSearchCourse,
  summarizeSection,
} from "./format";
import {
  NAMED_WINDOWS,
  parseCourseRef,
  parseDays,
  parseTime,
  resolveTerm,
  splitOnlineQuery,
  type CourseRef,
  type ResolvedTerm,
  type TimeOfDay,
} from "./parse";
import {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  searchCourses,
  type SearchInput,
} from "./search";

export const SEARCHNEU_MCP_VERSION = "0.2.0";

export const SERVER_INSTRUCTIONS = [
  "SearchNEU catalog tools for Northeastern University. Read-only.",
  "Call list_terms when the term is missing or ambiguous. A 6-digit code uses part 1. Spring 2027 defaults to the NEU term.",
  "Call list_subjects and list_nupaths before guessing filter codes.",
  "Call search_courses for a topic or for filters, then get_course and get_sections for one course.",
  "Call compare_courses to weigh credits, NUpaths, prerequisites, and seats.",
  "Call compare_sections before saying two sections fit in one schedule. Back-to-back meetings are not clashes.",
].join(" ");

export const TOOL_NAMES = [
  "list_terms",
  "search_courses",
  "get_course",
  "get_sections",
  "compare_courses",
  "compare_sections",
  "list_subjects",
  "list_nupaths",
] as const;

export type ToolName = (typeof TOOL_NAMES)[number];

export interface ToolText {
  ok?: false;
  isError?: boolean;
  text: string;
}

const termField = z
  .string()
  .describe(
    "Term name or code. Examples: Spring 2027, CPS Spring 2027, 202730 (part 1), 2027301. Omit for the latest NEU term.",
  )
  .optional();

const courseField = z
  .string()
  .describe("Course register. Examples: CS 3000, cs3000, CS-3000.");

const searchSchema = z.object({
  term: termField,
  query: z
    .string()
    .describe(
      "Keywords, or online / online classes to keep only online sections. A title such as online algorithms stays a keyword.",
    )
    .optional(),
  subject: z
    .union([z.string(), z.array(z.string())])
    .describe("Subject code from list_subjects, such as CS.")
    .optional(),
  nupath: z
    .union([z.string(), z.array(z.string())])
    .describe("NUpath short code from list_nupaths. Every code must match.")
    .optional(),
  campus: z
    .union([z.string(), z.array(z.string())])
    .describe("Campus name or code, such as Boston or Online.")
    .optional(),
  honors: z
    .boolean()
    .describe("When true, keep honors sections only.")
    .optional(),
  hasSeats: z
    .boolean()
    .describe("When true, keep sections that still have a seat.")
    .optional(),
  online: z
    .boolean()
    .describe("When true, keep online sections only.")
    .optional(),
  days: z
    .string()
    .describe(
      "Days the section must meet, all of them. Examples: MWF, Mon Wed, 1,3,5. R or Th is Thursday.",
    )
    .optional(),
  startTime: z
    .union([z.string(), z.number()])
    .describe(
      "Earliest start, such as 9:30, 2:00 PM, or 930. Every meeting must be inside the window.",
    )
    .optional(),
  endTime: z
    .union([z.string(), z.number()])
    .describe(
      "Latest end, such as 12:00 or 17:00. Every meeting must be inside the window.",
    )
    .optional(),
  timeOfDay: z
    .enum(["morning", "afternoon", "evening"])
    .describe("morning 8:00–12:00, afternoon 12:00–17:00, evening 17:00–22:00.")
    .optional(),
  page: z.number().int().describe("1-based page. Defaults to 1.").optional(),
  pageSize: z
    .number()
    .int()
    .describe(
      `Results per page. Defaults to ${DEFAULT_PAGE_SIZE}, maximum ${MAX_PAGE_SIZE}.`,
    )
    .optional(),
});

const courseSchema = z.object({
  term: termField,
  course: courseField,
});

const sectionsSchema = courseSchema.extend({
  crn: z.string().describe("When set, return only this CRN.").optional(),
});

const compareCoursesSchema = z.object({
  term: termField,
  courses: z
    .array(courseField)
    .min(2)
    .max(6)
    .describe('Two to six registers, such as ["CS 3000", "CS 3500"].'),
});

const compareSectionsSchema = z.object({
  term: termField,
  sections: z
    .array(
      z.object({
        course: courseField,
        crn: z.string().describe("CRN from get_sections."),
      }),
    )
    .min(2)
    .max(8)
    .describe("Two to eight sections to check for day and time clashes."),
});

const TOOLS: Record<ToolName, { description: string; schema: z.ZodTypeAny }> = {
  list_terms: {
    description:
      "List Northeastern terms grouped as neu, cps, and law. Call this when the user does not name a term, or when a name could be more than one college. Other tools accept a returned code (2027301) or a name (Spring 2027). A 6-digit code uses part 1.",
    schema: z.object({}),
  },
  search_courses: {
    description:
      "Search one term by keyword and filters: subject, nupath, campus, honors, hasSeats, online, days, and a time window. Days such as MWF mean the section meets on every listed day. Results are compact and paginated. If truncated is true, narrow the subject or keyword and search again. Then call get_course or get_sections for one hit, or compare_courses to weigh several. Resolve codes with list_subjects and list_nupaths first.",
    schema: searchSchema,
  },
  get_course: {
    description:
      "Fetch one course by a register such as CS 3000, cs3000, or CS-3000. Returns credits, NUpaths, prerequisites, a short description, open seats, campuses, and instructors. Call search_courses when you only have a topic. Call get_sections for meeting times and CRNs.",
    schema: courseSchema,
  },
  get_sections: {
    description:
      "List sections for one course: CRN, instructor, campus, honors, seats left, waitlist, and meeting days and times. Pass crn to return one section. Call compare_sections with the CRNs before saying two sections fit a schedule.",
    schema: sectionsSchema,
  },
  compare_courses: {
    description:
      "Compare 2 to 6 courses in one term on credits, NUpaths, prerequisites, open seats, campuses, and instructors. This does not check schedule clashes. Call compare_sections for clashes.",
    schema: compareCoursesSchema,
  },
  compare_sections: {
    description:
      "Compare 2 to 8 sections, each a course register plus a CRN from get_sections. Returns each section and any overlapping meetings. A meeting that ends when the next one starts is not a clash.",
    schema: compareSectionsSchema,
  },
  list_subjects: {
    description:
      "List subject codes and names. Call this before a search_courses subject filter, and to check a register prefix such as CS or CSYE.",
    schema: z.object({}),
  },
  list_nupaths: {
    description:
      "List NUpath short codes and names. Call this before a search_courses nupath filter. Pass the short code, such as ND or AD.",
    schema: z.object({}),
  },
};

export async function callSearchneuTool(
  catalog: CatalogSource,
  name: string,
  args: unknown,
): Promise<ToolText> {
  const tool = TOOLS[name as ToolName];
  if (!tool) {
    return error(
      `Unknown tool ${name}. Call one of: ${TOOL_NAMES.join(", ")}.`,
    );
  }
  const parsed = tool.schema.safeParse(args ?? {});
  if (!parsed.success) {
    const issue = parsed.error.issues[0]?.message ?? "Invalid arguments.";
    return error(`${issue} Check the tool description and try again.`);
  }
  try {
    return await dispatch(catalog, name as ToolName, parsed.data);
  } catch (caught) {
    const message =
      caught instanceof Error ? caught.message : "Catalog read failed.";
    return error(
      `${message} Try the same tool again, or call list_terms if the term was the problem.`,
    );
  }
}

export function registerSearchneuTools(
  server: {
    registerTool: (
      name: string,
      config: {
        title?: string;
        description?: string;
        inputSchema?: z.ZodTypeAny;
      },
      cb: (args: Record<string, unknown>) => Promise<{
        isError?: boolean;
        content: { type: "text"; text: string }[];
      }>,
    ) => void;
  },
  catalog: CatalogSource,
): void {
  for (const name of TOOL_NAMES) {
    const tool = TOOLS[name];
    server.registerTool(
      name,
      {
        title: name,
        description: tool.description,
        inputSchema: tool.schema,
        annotations: { readOnlyHint: true },
      } as {
        title: string;
        description: string;
        inputSchema: z.ZodTypeAny;
      },
      async (args) => toContent(await callSearchneuTool(catalog, name, args)),
    );
  }
}

export function createSearchneuMcpHandler(
  catalog: CatalogSource,
  version = SEARCHNEU_MCP_VERSION,
) {
  return createMcpHandler(
    (server) => {
      registerSearchneuTools(server, catalog);
    },
    {
      serverInfo: { name: "searchneu", version },
      instructions: SERVER_INSTRUCTIONS,
    },
  );
}

async function dispatch(
  catalog: CatalogSource,
  name: ToolName,
  args: unknown,
): Promise<ToolText> {
  switch (name) {
    case "list_terms":
      return listTerms(catalog);
    case "list_subjects":
      return listSubjects(catalog);
    case "list_nupaths":
      return listNupaths(catalog);
    case "search_courses":
      return search(catalog, args as z.infer<typeof searchSchema>);
    case "get_course":
      return getCourse(catalog, args as z.infer<typeof courseSchema>);
    case "get_sections":
      return getSections(catalog, args as z.infer<typeof sectionsSchema>);
    case "compare_courses":
      return compareCourses(
        catalog,
        args as z.infer<typeof compareCoursesSchema>,
      );
    case "compare_sections":
      return compareSections(
        catalog,
        args as z.infer<typeof compareSectionsSchema>,
      );
  }
}

async function listTerms(catalog: CatalogSource): Promise<ToolText> {
  const grouped = await catalog.getTerms();
  const shape = (college: "neu" | "cps" | "law") =>
    grouped[college].map((term) => ({
      code: `${term.term}${term.part}`,
      term: term.term,
      part: term.part,
      name: term.name,
    }));
  return ok({
    terms: { neu: shape("neu"), cps: shape("cps"), law: shape("law") },
    note: "Pass code or name to other tools. A 6-digit code uses part 1. Spring 2027 defaults to NEU; pass a college hint such as CPS Spring 2027 for another college.",
  });
}

async function listSubjects(catalog: CatalogSource): Promise<ToolText> {
  const subjects = await catalog.getSubjects();
  return ok({
    subjects: subjects.map((subject) => ({
      code: subject.code,
      name: subject.name,
    })),
  });
}

async function listNupaths(catalog: CatalogSource): Promise<ToolText> {
  const nupaths = await catalog.getNupaths();
  return ok({
    nupaths: nupaths.map((nupath) => ({
      short: nupath.short,
      name: nupath.name,
    })),
  });
}

async function search(
  catalog: CatalogSource,
  args: z.infer<typeof searchSchema>,
): Promise<ToolText> {
  const term = await requireTerm(catalog, args.term);
  if (!term.ok) return term;
  const built = buildSearchInput(args);
  if (!built.ok) return built;
  const result = await searchCourses(catalog, term.term.code, built.input);
  if (!result.ok) return error(result.message);
  return ok({
    term: termPayload(term.term),
    query: built.input.keyword,
    page: result.page,
    pageSize: result.pageSize,
    total: result.total,
    truncated: result.truncated,
    ...(result.truncated
      ? {
          unscanned: result.unscanned,
          note: `Day or time filters scanned ${result.scanned} course-level matches and left ${result.unscanned} unscanned. Narrow the subject or keyword and call search_courses again.`,
        }
      : {}),
    results: result.courses.map(summarizeSearchCourse),
  });
}

async function getCourse(
  catalog: CatalogSource,
  args: z.infer<typeof courseSchema>,
): Promise<ToolText> {
  const term = await requireTerm(catalog, args.term);
  if (!term.ok) return term;
  const ref = requireCourse(args.course);
  if (!ref.ok) return ref;
  const loaded = await loadCourse(catalog, term.term, ref.course);
  if (!loaded.ok) return loaded;
  return ok({
    term: termPayload(term.term),
    course: summarizeDetailedCourse(loaded.course, loaded.sections),
  });
}

async function getSections(
  catalog: CatalogSource,
  args: z.infer<typeof sectionsSchema>,
): Promise<ToolText> {
  const term = await requireTerm(catalog, args.term);
  if (!term.ok) return term;
  const ref = requireCourse(args.course);
  if (!ref.ok) return ref;
  const loaded = await loadCourse(catalog, term.term, ref.course);
  if (!loaded.ok) return loaded;
  let sections = loaded.sections;
  if (args.crn) {
    sections = sections.filter((section) => section.crn === args.crn);
    if (sections.length === 0) {
      const available = loaded.sections.map((section) => section.crn);
      const listed = available.length > 0 ? available.join(", ") : "(none)";
      return error(
        `No section with CRN ${args.crn} for ${ref.course.register}. Call get_sections without a CRN. CRNs: ${listed}.`,
      );
    }
  }
  return ok({
    term: termPayload(term.term),
    course: ref.course.register,
    sections: sections.map(summarizeSection),
  });
}

async function compareCourses(
  catalog: CatalogSource,
  args: z.infer<typeof compareCoursesSchema>,
): Promise<ToolText> {
  const term = await requireTerm(catalog, args.term);
  if (!term.ok) return term;
  const courses = [];
  for (const raw of args.courses) {
    const ref = requireCourse(raw);
    if (!ref.ok) return ref;
    const loaded = await loadCourse(catalog, term.term, ref.course);
    if (!loaded.ok) return loaded;
    const { description, ...summary } = summarizeDetailedCourse(
      loaded.course,
      loaded.sections,
    );
    void description;
    courses.push(summary);
  }
  return ok({
    term: termPayload(term.term),
    courses,
    note: "Schedule clashes are reported by compare_sections, not compare_courses.",
  });
}

async function compareSections(
  catalog: CatalogSource,
  args: z.infer<typeof compareSectionsSchema>,
): Promise<ToolText> {
  const term = await requireTerm(catalog, args.term);
  if (!term.ok) return term;
  const seen = new Set<string>();
  const sections = [];
  const scheduled = [];
  for (const item of args.sections) {
    const key = `${item.course} ${item.crn}`;
    if (seen.has(key)) {
      return error(
        `Section ${item.course} CRN ${item.crn} was passed more than once. Call compare_sections with each section once.`,
      );
    }
    seen.add(key);
    const ref = requireCourse(item.course);
    if (!ref.ok) return ref;
    const loaded = await loadCourse(catalog, term.term, ref.course);
    if (!loaded.ok) return loaded;
    const section = loaded.sections.find((row) => row.crn === item.crn);
    if (!section) {
      return error(
        `No section with CRN ${item.crn} for ${ref.course.register}. Call get_sections to list CRNs.`,
      );
    }
    sections.push({
      course: ref.course.register,
      ...summarizeSection(section),
    });
    scheduled.push({
      register: ref.course.register,
      crn: section.crn,
      meetings: section.meetingTimes,
    });
  }
  const clashes = findClashes(scheduled);
  return ok({
    term: termPayload(term.term),
    sections,
    clashes,
    compatible: clashes.length === 0,
  });
}

function buildSearchInput(
  args: z.infer<typeof searchSchema>,
): { ok: true; input: SearchInput } | ToolText {
  const query = splitOnlineQuery(args.query ?? "");
  let startTime =
    args.startTime === undefined ? undefined : parseTime(args.startTime);
  let endTime =
    args.endTime === undefined ? undefined : parseTime(args.endTime);
  if (args.startTime !== undefined && startTime === undefined) {
    return error(
      `Could not read startTime "${String(args.startTime)}". Use 9:30, 2:00 PM, or 930.`,
    );
  }
  if (args.endTime !== undefined && endTime === undefined) {
    return error(
      `Could not read endTime "${String(args.endTime)}". Use 12:00, 5:00 PM, or 1700.`,
    );
  }
  if (args.timeOfDay) {
    const window = NAMED_WINDOWS[args.timeOfDay as TimeOfDay];
    startTime = startTime ?? window.start;
    endTime = endTime ?? window.end;
  }
  if (
    startTime !== undefined &&
    endTime !== undefined &&
    startTime >= endTime
  ) {
    return error("startTime must be earlier than endTime.");
  }
  const days = args.days === undefined ? undefined : parseDays(args.days);
  if (args.days !== undefined && !days) {
    return error(
      `Could not read days "${args.days}". Use MWF, Mon Wed, Th, or 1,3,5. The section must meet on every listed day.`,
    );
  }
  return {
    ok: true,
    input: {
      keyword: query.keyword,
      subjects: asList(args.subject),
      nupaths: asList(args.nupath),
      campuses: asList(args.campus),
      honors: args.honors === true,
      hasSeats: args.hasSeats === true,
      online: args.online === true || query.online,
      days,
      startTime,
      endTime,
      page: args.page ?? 1,
      pageSize: args.pageSize ?? DEFAULT_PAGE_SIZE,
    },
  };
}

async function requireTerm(
  catalog: CatalogSource,
  input?: string,
): Promise<{ ok: true; term: ResolvedTerm } | ToolText> {
  const resolved = resolveTerm(await catalog.getTerms(), input);
  if (!resolved.ok) return error(resolved.message);
  return { ok: true, term: resolved.term };
}

function requireCourse(
  input: string,
): { ok: true; course: CourseRef } | ToolText {
  const course = parseCourseRef(input);
  if (!course) {
    return error(
      `Could not read "${input}" as a course. Use a register like CS 3000. Call search_courses for a topic, or list_subjects for subject codes.`,
    );
  }
  return { ok: true, course };
}

async function loadCourse(
  catalog: CatalogSource,
  term: ResolvedTerm,
  course: CourseRef,
): Promise<{ ok: true; course: Course; sections: Section[] } | ToolText> {
  const row = await catalog.getCourseByRegister(
    term.code,
    course.subject,
    course.number,
  );
  if (!row) {
    return error(
      `No course ${course.register} in ${term.name} (${term.code}). Call search_courses with a keyword, or list_subjects to check the subject code.`,
    );
  }
  const sections = await catalog.getSectionsByCourseId(row.id);
  return { ok: true, course: row, sections };
}

function termPayload(term: ResolvedTerm) {
  return {
    code: term.code,
    name: term.name,
    college: term.college,
    ...(term.alternatives.length > 0
      ? {
          alternatives: term.alternatives.map((item) => ({
            code: item.code,
            name: item.name,
            college: item.college,
          })),
        }
      : {}),
  };
}

function asList(value: string | string[] | undefined): string[] {
  if (!value) return [];
  const values = Array.isArray(value) ? value : [value];
  return values.map((item) => item.trim()).filter(Boolean);
}

function ok(data: unknown): ToolText {
  return { text: JSON.stringify(data) };
}

function error(message: string): ToolText & { ok: false } {
  return { ok: false, isError: true, text: message };
}

function toContent(result: ToolText) {
  return {
    ...(result.isError ? { isError: true as const } : {}),
    content: [{ type: "text" as const, text: result.text }],
  };
}
