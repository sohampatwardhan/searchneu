import MiniSearch from "minisearch";
import type {
  Campus,
  CourseSearchResult,
  Nupath,
  Section,
  Subject,
} from "@/lib/catalog/types";
import type { CatalogSource } from "./catalog";
import { asCount, stringList } from "./format";

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 50;
export const SECTION_SCAN_LIMIT = 80;
export const SECTION_SCAN_CONCURRENCY = 8;

export interface SearchInput {
  keyword: string;
  subjects: string[];
  nupaths: string[];
  campuses: string[];
  honors: boolean;
  hasSeats: boolean;
  online: boolean;
  days?: number[];
  startTime?: number;
  endTime?: number;
  page: number;
  pageSize: number;
}

export type SearchOutcome =
  | {
      ok: true;
      courses: CourseSearchResult[];
      total: number;
      page: number;
      pageSize: number;
      truncated: boolean;
      unscanned: number;
      scanned: number;
    }
  | { ok: false; message: string };

export async function searchCourses(
  catalog: CatalogSource,
  termCode: string,
  input: SearchInput,
): Promise<SearchOutcome> {
  if (input.page < 1 || !Number.isInteger(input.page)) {
    return {
      ok: false,
      message: "page must be an integer of 1 or more.",
    };
  }
  if (
    input.pageSize < 1 ||
    input.pageSize > MAX_PAGE_SIZE ||
    !Number.isInteger(input.pageSize)
  ) {
    return {
      ok: false,
      message: `pageSize must be an integer from 1 to ${MAX_PAGE_SIZE}.`,
    };
  }

  const needsReference =
    input.subjects.length > 0 ||
    input.nupaths.length > 0 ||
    input.campuses.length > 0;
  const [courses, subjects, nupaths, campuses] = await Promise.all([
    catalog.getAllCoursesForTerm(termCode),
    needsReference && input.subjects.length > 0
      ? catalog.getSubjects()
      : Promise.resolve([] as Subject[]),
    needsReference && input.nupaths.length > 0
      ? catalog.getNupaths()
      : Promise.resolve([] as Nupath[]),
    needsReference && input.campuses.length > 0
      ? catalog.getCampuses()
      : Promise.resolve([] as Campus[]),
  ]);

  const subjectFilter = resolveCodes(
    input.subjects,
    subjects.map((subject) => subject.code),
    "subject",
    "list_subjects",
  );
  if (!subjectFilter.ok) return subjectFilter;
  const nupathFilter = resolveCodes(
    input.nupaths,
    nupaths.map((nupath) => nupath.short),
    "NUpath",
    "list_nupaths",
  );
  if (!nupathFilter.ok) return nupathFilter;
  const campusFilter = resolveCampuses(input.campuses, campuses);
  if (!campusFilter.ok) return campusFilter;

  const ranked = input.keyword
    ? rankCourses(courses, input.keyword)
    : byName(courses);
  const filtered = ranked.filter((course) =>
    courseMatches(course, {
      subjects: subjectFilter.values,
      nupaths: nupathFilter.values,
      campuses: campusFilter.names,
      honors: input.honors,
      hasSeats: input.hasSeats,
      online: input.online,
    }),
  );

  const needsSections =
    (input.days !== undefined && input.days.length > 0) ||
    input.startTime !== undefined ||
    input.endTime !== undefined;

  let matched = filtered;
  let truncated = false;
  let unscanned = 0;
  let scanned = 0;
  if (needsSections) {
    const window = filtered.slice(0, SECTION_SCAN_LIMIT);
    scanned = window.length;
    unscanned = filtered.length - scanned;
    truncated = unscanned > 0;
    const sections = await mapLimit(
      window,
      SECTION_SCAN_CONCURRENCY,
      (course) => catalog.getSectionsByCourseId(course.id),
    );
    matched = window.filter((course, index) =>
      sections[index].some((section) =>
        sectionMatches(section, input, campusFilter.names),
      ),
    );
  }

  const start = (input.page - 1) * input.pageSize;
  return {
    ok: true,
    courses: matched.slice(start, start + input.pageSize),
    total: matched.length,
    page: input.page,
    pageSize: input.pageSize,
    truncated,
    unscanned,
    scanned,
  };
}

function rankCourses(
  courses: CourseSearchResult[],
  keyword: string,
): CourseSearchResult[] {
  const byId = new Map(courses.map((course) => [String(course.id), course]));
  const index = new MiniSearch<CourseSearchResult>({
    fields: ["name", "register", "faculty", "courseNumber"],
    searchOptions: {
      boost: { register: 1, name: 0.2, faculty: -0.5 },
      prefix: true,
      fuzzy: 0.2,
      combineWith: "AND",
    },
    extractField: (doc, fieldName) => {
      if (fieldName === "register") {
        return `${doc.subjectCode}${doc.courseNumber}`;
      }
      if (fieldName === "faculty") {
        return stringList(doc.faculty).join(" ");
      }
      const value = doc[fieldName as keyof CourseSearchResult];
      return typeof value === "string" || typeof value === "number"
        ? String(value)
        : "";
    },
  });
  index.addAll(courses);
  return index
    .search(keyword)
    .map((hit) => byId.get(String(hit.id)))
    .filter((course): course is CourseSearchResult => course !== undefined);
}

function byName(courses: CourseSearchResult[]): CourseSearchResult[] {
  return [...courses].sort((a, b) => a.name.localeCompare(b.name));
}

function courseMatches(
  course: CourseSearchResult,
  filters: {
    subjects: string[];
    nupaths: string[];
    campuses: string[];
    honors: boolean;
    hasSeats: boolean;
    online: boolean;
  },
): boolean {
  const subject = course.subjectCode.toLowerCase();
  if (
    filters.subjects.length > 0 &&
    !filters.subjects.some((code) => code.toLowerCase() === subject)
  ) {
    return false;
  }
  const nupaths = stringList(course.nupaths).map((code) => code.toLowerCase());
  if (
    filters.nupaths.length > 0 &&
    !filters.nupaths.every((code) => nupaths.includes(code.toLowerCase()))
  ) {
    return false;
  }
  const campuses = stringList(course.campus).map((name) => name.toLowerCase());
  if (
    filters.campuses.length > 0 &&
    !filters.campuses.some((name) => campuses.includes(name.toLowerCase()))
  ) {
    return false;
  }
  if (filters.honors && !course.honors) return false;
  if (filters.hasSeats && asCount(course.sectionsWithSeats) <= 0) return false;
  if (filters.online && !isOnlineCourse(course)) return false;
  return true;
}

function sectionMatches(
  section: Section,
  input: SearchInput,
  campusNames: string[],
): boolean {
  if (input.honors && !section.honors) return false;
  if (input.hasSeats && section.seatRemaining <= 0) return false;
  if (input.online && !isOnlineSection(section)) return false;
  if (campusNames.length > 0) {
    const campus = section.campus.toLowerCase();
    if (!campusNames.some((name) => name.toLowerCase() === campus))
      return false;
  }
  const meetings = section.meetingTimes ?? [];
  if (input.days && input.days.length > 0) {
    const present = new Set(meetings.flatMap((meeting) => meeting.days));
    if (!input.days.every((day) => present.has(day))) return false;
  }
  if (input.startTime !== undefined || input.endTime !== undefined) {
    if (meetings.length === 0) return false;
    for (const meeting of meetings) {
      if (
        input.startTime !== undefined &&
        meeting.startTime < input.startTime
      ) {
        return false;
      }
      if (input.endTime !== undefined && meeting.endTime > input.endTime) {
        return false;
      }
    }
  }
  return true;
}

function isOnlineCourse(course: CourseSearchResult): boolean {
  return (
    stringList(course.campus).some((campus) => /online/i.test(campus)) ||
    stringList(course.classType).some((kind) => /online/i.test(kind))
  );
}

function isOnlineSection(section: Section): boolean {
  return /online/i.test(section.campus) || /online/i.test(section.classType);
}

function resolveCodes(
  requested: string[],
  known: string[],
  label: string,
  tool: string,
): { ok: true; values: string[] } | { ok: false; message: string } {
  if (requested.length === 0) return { ok: true, values: [] };
  const byKey = new Map(known.map((code) => [code.toLowerCase(), code]));
  const values: string[] = [];
  const unknown: string[] = [];
  for (const code of requested) {
    const match = byKey.get(code.trim().toLowerCase());
    if (!match) unknown.push(code.trim());
    else values.push(match);
  }
  if (unknown.length > 0) {
    const legal = known.length > 0 ? known.join(", ") : "(none loaded)";
    return {
      ok: false,
      message: `Unknown ${label} ${unknown.join(", ")}. Call ${tool}. Known values: ${legal}.`,
    };
  }
  return { ok: true, values };
}

function resolveCampuses(
  requested: string[],
  campuses: Campus[],
): { ok: true; names: string[] } | { ok: false; message: string } {
  if (requested.length === 0) return { ok: true, names: [] };
  const names: string[] = [];
  const unknown: string[] = [];
  for (const raw of requested) {
    const key = raw.trim().toLowerCase();
    const match = campuses.find(
      (campus) =>
        campus.name.toLowerCase() === key || campus.code.toLowerCase() === key,
    );
    if (!match) unknown.push(raw.trim());
    else names.push(match.name);
  }
  if (unknown.length > 0) {
    const legal =
      campuses.length > 0
        ? campuses.map((campus) => `${campus.name} (${campus.code})`).join(", ")
        : "(none loaded)";
    return {
      ok: false,
      message: `Unknown campus ${unknown.join(", ")}. Known campuses: ${legal}.`,
    };
  }
  return { ok: true, names };
}

async function mapLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const workers = Array.from(
    { length: Math.min(limit, items.length) },
    async () => {
      while (cursor < items.length) {
        const index = cursor;
        cursor += 1;
        results[index] = await fn(items[index]);
      }
    },
  );
  await Promise.all(workers);
  return results;
}
