import type { GroupedTerms, Term } from "@/lib/catalog/types";

export type College = "neu" | "cps" | "law";

export interface TermChoice {
  /** 6-digit Banner code plus part of term, the form the DAL expects. */
  code: string;
  term: string;
  part: string;
  name: string;
  college: College;
}

export interface ResolvedTerm extends TermChoice {
  alternatives: TermChoice[];
}

export type TermResult =
  { ok: true; term: ResolvedTerm } | { ok: false; message: string };

export interface CourseRef {
  subject: string;
  number: string;
  register: string;
}

const DAY_LETTER: Record<string, number> = {
  u: 0,
  m: 1,
  t: 2,
  w: 3,
  r: 4,
  f: 5,
  s: 6,
};

const DAY_NAME: Record<string, number> = {
  su: 0,
  sun: 0,
  sunday: 0,
  m: 1,
  mo: 1,
  mon: 1,
  monday: 1,
  t: 2,
  tu: 2,
  tue: 2,
  tues: 2,
  tuesday: 2,
  w: 3,
  we: 3,
  wed: 3,
  wednesday: 3,
  r: 4,
  th: 4,
  thu: 4,
  thur: 4,
  thurs: 4,
  thursday: 4,
  f: 5,
  fr: 5,
  fri: 5,
  friday: 5,
  s: 6,
  sa: 6,
  sat: 6,
  saturday: 6,
  u: 0,
};

export const NAMED_WINDOWS = {
  morning: { start: 800, end: 1200 },
  afternoon: { start: 1200, end: 1700 },
  evening: { start: 1700, end: 2200 },
} as const;

export type TimeOfDay = keyof typeof NAMED_WINDOWS;

export function collegeOfTermCode(term6: string): College | undefined {
  const digit = term6.charAt(5);
  if (digit === "0") return "neu";
  if (digit === "4" || digit === "5") return "cps";
  if (digit === "2" || digit === "8") return "law";
  return undefined;
}

export function parseTermCode(
  input: string,
): { term: string; part: string } | undefined {
  const trimmed = input.trim();
  const dashed = /^(\d{6})[-.](\d+)$/.exec(trimmed);
  if (dashed) return { term: dashed[1], part: dashed[2] };
  if (/^\d{6}$/.test(trimmed)) return { term: trimmed, part: "1" };
  if (/^\d{7,9}$/.test(trimmed)) {
    return { term: trimmed.slice(0, 6), part: trimmed.slice(6) };
  }
  return undefined;
}

export function parseCourseRef(input: string): CourseRef | undefined {
  const match = /^([A-Za-z]{2,4})\s*[- ]?\s*([A-Za-z0-9]{3,5})$/.exec(
    input.trim(),
  );
  if (!match) return undefined;
  const subject = match[1].toUpperCase();
  const number = match[2].toUpperCase();
  return { subject, number, register: `${subject} ${number}` };
}

/**
 * Compact tokens such as MWF use Banner letters (R = Thursday, U = Sunday).
 * Separated names (`Mon`, `Th`) and numbers 0–6 are also accepted.
 * Every returned day is one the section must meet.
 */
export function parseDays(input: string): number[] | undefined {
  const trimmed = input.trim();
  if (!trimmed) return undefined;

  if (/^[MTWRFSU]+$/i.test(trimmed)) {
    return uniqueSorted(
      [...trimmed.toLowerCase()].map((letter) => DAY_LETTER[letter]),
    );
  }

  const tokens = trimmed.split(/[\s,/+&]+/).filter(Boolean);
  const days: number[] = [];
  for (const token of tokens) {
    if (/^\d$/.test(token)) {
      const day = Number(token);
      if (day > 6) return undefined;
      days.push(day);
      continue;
    }
    const day = DAY_NAME[token.toLowerCase()];
    if (day === undefined) return undefined;
    days.push(day);
  }
  return days.length > 0 ? uniqueSorted(days) : undefined;
}

/** Parse a clock time to HHMM. Accepts 930, "9:30", "2:00 PM", and "14:30". */
export function parseTime(input: string | number): number | undefined {
  if (typeof input === "number") {
    if (!Number.isInteger(input) || input < 0 || input > 2359) return undefined;
    if (input % 100 > 59) return undefined;
    return input;
  }

  const trimmed = input.trim().toLowerCase();
  const ampm = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm)$/.exec(trimmed);
  if (ampm) {
    let hour = Number(ampm[1]);
    const minute = Number(ampm[2] ?? "0");
    if (hour < 1 || hour > 12 || minute > 59) return undefined;
    if (ampm[3] === "am" && hour === 12) hour = 0;
    if (ampm[3] === "pm" && hour !== 12) hour += 12;
    return hour * 100 + minute;
  }

  const clock = /^(\d{1,2}):(\d{2})$/.exec(trimmed);
  if (clock) {
    const hour = Number(clock[1]);
    const minute = Number(clock[2]);
    if (hour > 23 || minute > 59) return undefined;
    return hour * 100 + minute;
  }

  if (/^\d{3,4}$/.test(trimmed)) return parseTime(Number(trimmed));
  return undefined;
}

/**
 * "online", "online classes", and "online only" are a filter, not a title.
 * A longer query such as "online algorithms" stays a keyword.
 */
export function splitOnlineQuery(query: string): {
  online: boolean;
  keyword: string;
} {
  const trimmed = query.trim();
  if (/^(online|remote)(\s+(only|classes|courses|sections))?$/i.test(trimmed)) {
    return { online: true, keyword: "" };
  }
  return { online: false, keyword: trimmed };
}

export function resolveTerm(grouped: GroupedTerms, input?: string): TermResult {
  const rows = flattenTerms(grouped);
  if (input === undefined || input.trim() === "") {
    const latest = rows
      .filter((row) => row.college === "neu" && row.part === "1")
      .sort((a, b) => b.term.localeCompare(a.term))[0];
    if (!latest) {
      return {
        ok: false,
        message: "No NEU term is loaded. Call list_terms.",
      };
    }
    return { ok: true, term: { ...latest, alternatives: [] } };
  }

  const coded = parseTermCode(input);
  if (coded) {
    const match = rows.find(
      (row) => row.term === coded.term && row.part === coded.part,
    );
    if (!match) {
      return {
        ok: false,
        message: `No term with code ${coded.term}${coded.part}. Call list_terms to see codes and names.`,
      };
    }
    return { ok: true, term: { ...match, alternatives: [] } };
  }

  const { college, rest } = extractCollegeHint(input);
  const wanted = normalizeTermName(rest);
  if (!wanted) {
    return {
      ok: false,
      message: `Could not read "${input}" as a term. Call list_terms, or pass a name like Spring 2027 or a code like 202730.`,
    };
  }

  let matches = rows.filter((row) => normalizeTermName(row.name) === wanted);
  if (college) {
    matches = matches.filter((row) => row.college === college);
  }
  if (matches.length === 0) {
    return {
      ok: false,
      message: `No term matches "${input.trim()}". Call list_terms to see codes and names.`,
    };
  }
  if (matches.length === 1) {
    return { ok: true, term: { ...matches[0], alternatives: [] } };
  }

  const preferred =
    matches.find((row) => row.college === "neu" && row.part === "1") ??
    (college ? matches.find((row) => row.part === "1") : undefined);
  if (!preferred) {
    const listed = matches
      .map((row) => `${row.name} (${row.code}, ${row.college})`)
      .join(", ");
    return {
      ok: false,
      message: `"${input.trim()}" matches more than one term and none is NEU part 1. Pass a college hint such as CPS Spring 2027, or a term code. Matches: ${listed}. Call list_terms for the full list.`,
    };
  }

  return {
    ok: true,
    term: {
      ...preferred,
      alternatives: matches.filter((row) => row.code !== preferred.code),
    },
  };
}

function flattenTerms(grouped: GroupedTerms): TermChoice[] {
  const rows: TermChoice[] = [];
  for (const term of [...grouped.neu, ...grouped.cps, ...grouped.law]) {
    const choice = toChoice(term);
    if (choice) rows.push(choice);
  }
  return rows;
}

function toChoice(term: Term): TermChoice | undefined {
  const college = collegeOfTermCode(term.term);
  if (!college || !term.part) return undefined;
  return {
    code: `${term.term}${term.part}`,
    term: term.term,
    part: term.part,
    name: term.name,
    college,
  };
}

function extractCollegeHint(input: string): {
  college?: College;
  rest: string;
} {
  const patterns: { college: College; pattern: RegExp }[] = [
    { college: "cps", pattern: /\b(cps|college of professional studies)\b/i },
    { college: "law", pattern: /\b(law|school of law)\b/i },
    { college: "neu", pattern: /\b(neu|northeastern(?: university)?)\b/i },
  ];
  for (const { college, pattern } of patterns) {
    if (pattern.test(input)) {
      return {
        college,
        rest: input.replace(pattern, " ").replace(/\s+/g, " ").trim(),
      };
    }
  }
  return { rest: input.trim() };
}

function normalizeTermName(name: string): string {
  return name
    .toLowerCase()
    .replace(/\(view only\)/g, " ")
    .replace(/\bsemester\b/g, " ")
    .replace(/\bquarter\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function uniqueSorted(days: number[]): number[] {
  return [...new Set(days)].sort((a, b) => a - b);
}
