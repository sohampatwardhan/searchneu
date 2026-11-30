import type { Course, CourseSearchResult, Section } from "@/lib/catalog/types";

const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const DESCRIPTION_LIMIT = 600;

export interface CourseSummary {
  id: number;
  register: string;
  name: string;
  subject: string;
  courseNumber: string;
  credits: string;
  nupaths: string[];
  prereqs: string;
  coreqs: string;
  sectionsWithSeats: number;
  totalSections: number;
  campuses: string[];
  instructors: string[];
  honors: boolean;
}

export interface CourseDetail extends CourseSummary {
  description: string;
}

export interface MeetingSummary {
  days: string;
  start: string;
  end: string;
  where?: string;
}

export interface SectionSummary {
  crn: string;
  instructor: string;
  campus: string;
  honors: boolean;
  classType: string;
  seats: { remaining: number; capacity: number };
  waitlist: { remaining: number; capacity: number };
  meetings: MeetingSummary[];
}

export function formatCredits(min: string, max: string): string {
  const low = creditToken(min);
  const high = creditToken(max);
  return low === high ? low : `${low}-${high}`;
}

export function formatTime(hhmm: number): string {
  const minute = hhmm % 100;
  let hour = Math.floor(hhmm / 100);
  const suffix = hour >= 12 ? "PM" : "AM";
  hour %= 12;
  if (hour === 0) hour = 12;
  return `${hour}:${minute.toString().padStart(2, "0")} ${suffix}`;
}

export function formatDays(days: number[]): string {
  return [...days]
    .sort((a, b) => a - b)
    .map((day) => DAY_SHORT[day] ?? String(day))
    .join(" ");
}

export function formatDayName(day: number): string {
  return (
    [
      "Sunday",
      "Monday",
      "Tuesday",
      "Wednesday",
      "Thursday",
      "Friday",
      "Saturday",
    ][day] ?? String(day)
  );
}

/** Walk a Requisite tree into one line. `{}` and anything unrecognized is "none". */
export function formatRequisite(value: unknown): string {
  if (value === null || typeof value !== "object") return "none";
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record);
  if (keys.length === 0) return "none";

  if (
    typeof record.subject === "string" &&
    typeof record.courseNumber === "string"
  ) {
    return `${record.subject} ${record.courseNumber}`;
  }
  if (typeof record.name === "string" && typeof record.score === "number") {
    return `${record.name} ${record.score}`;
  }
  if (
    (record.type === "and" || record.type === "or") &&
    Array.isArray(record.items)
  ) {
    const parts = record.items
      .map((item) => formatRequisite(item))
      .filter((part) => part !== "none");
    if (parts.length === 0) return "none";
    if (parts.length === 1) return parts[0];
    const joiner = record.type === "and" ? " AND " : " OR ";
    return `(${parts.join(joiner)})`;
  }
  return "none";
}

export function facultyList(faculty: unknown): string[] {
  return uniqueSorted(stringList(faculty));
}

export function stringList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.filter(
      (item): item is string =>
        typeof item === "string" && item.trim().length > 0,
    );
  }
  if (typeof value === "string" && value.trim().length > 0)
    return [value.trim()];
  return [];
}

export function asCount(value: unknown): number {
  const count = Number(value);
  return Number.isFinite(count) ? count : 0;
}

export function trimDescription(description: string): string {
  const clean = description.trim();
  if (clean.length <= DESCRIPTION_LIMIT) return clean;
  return `${clean.slice(0, DESCRIPTION_LIMIT - 1)}…`;
}

export function summarizeSearchCourse(
  course: CourseSearchResult,
): CourseSummary {
  return {
    id: course.id,
    register: `${course.subjectCode} ${course.courseNumber}`,
    name: course.name,
    subject: course.subjectCode,
    courseNumber: course.courseNumber,
    credits: formatCredits(course.minCredits, course.maxCredits),
    nupaths: uniqueSorted(stringList(course.nupaths)),
    prereqs: formatRequisite(course.prereqs),
    coreqs: formatRequisite(course.coreqs),
    sectionsWithSeats: asCount(course.sectionsWithSeats),
    totalSections: asCount(course.totalSections),
    campuses: uniqueSorted(stringList(course.campus)),
    instructors: facultyList(course.faculty),
    honors: Boolean(course.honors),
  };
}

export function summarizeDetailedCourse(
  course: Course,
  sections: Section[],
): CourseDetail {
  return {
    id: course.id,
    register: `${course.subjectCode} ${course.courseNumber}`,
    name: course.name,
    subject: course.subjectCode,
    courseNumber: course.courseNumber,
    credits: formatCredits(course.minCredits, course.maxCredits),
    nupaths: uniqueSorted(stringList(course.nupaths)),
    prereqs: formatRequisite(course.prereqs),
    coreqs: formatRequisite(course.coreqs),
    sectionsWithSeats: sections.filter((section) => section.seatRemaining > 0)
      .length,
    totalSections: sections.length,
    campuses: uniqueSorted(sections.map((section) => section.campus)),
    instructors: uniqueSorted(
      sections.map((section) => section.faculty).filter((name) => name.trim()),
    ),
    honors: sections.some((section) => section.honors),
    description: trimDescription(course.description ?? ""),
  };
}

export function summarizeSection(section: Section): SectionSummary {
  return {
    crn: section.crn,
    instructor: section.faculty,
    campus: section.campus,
    honors: section.honors,
    classType: section.classType,
    seats: {
      remaining: section.seatRemaining,
      capacity: section.seatCapacity,
    },
    waitlist: {
      remaining: section.waitlistRemaining,
      capacity: section.waitlistCapacity,
    },
    meetings: section.meetingTimes.map((meeting) => {
      const where = meetingWhere(meeting.room);
      return {
        days: formatDays(meeting.days),
        start: formatTime(meeting.startTime),
        end: formatTime(meeting.endTime),
        ...(where ? { where } : {}),
      };
    }),
  };
}

function meetingWhere(
  room: Section["meetingTimes"][number]["room"],
): string | undefined {
  if (!room) return undefined;
  const parts = [room.building?.name, room.number].filter(
    (part): part is string => Boolean(part && part.trim()),
  );
  return parts.length > 0 ? parts.join(" ") : undefined;
}

function creditToken(value: string): string {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return value;
  return Number.isInteger(amount) ? String(amount) : String(amount);
}

function uniqueSorted(values: string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))].sort(
    (a, b) => a.localeCompare(b),
  );
}
