import type {
  Campus,
  Course,
  CourseSearchResult,
  GroupedTerms,
  Nupath,
  Section,
  Subject,
  Term,
} from "@/lib/catalog/types";
import type { CatalogSource } from "./catalog";

export const SPRING_2027 = "2027301";

export function termRow(
  partial: Partial<Term> & Pick<Term, "term" | "name">,
): Term {
  return { id: Number(partial.term), part: "1", ...partial };
}

export function sampleTerms(): GroupedTerms {
  return {
    neu: [
      termRow({ id: 2, term: "202610", name: "Fall 2026" }),
      termRow({ id: 1, term: "202730", name: "Spring 2027 Semester" }),
    ],
    cps: [termRow({ id: 3, term: "202734", name: "Spring 2027" })],
    law: [termRow({ id: 4, term: "202732", name: "Spring 2027 (View Only)" })],
  };
}

export function courseRow(
  partial: Partial<CourseSearchResult> &
    Pick<CourseSearchResult, "id" | "name" | "subjectCode" | "courseNumber">,
): CourseSearchResult {
  return {
    faculty: "Smith, Ada",
    maxCredits: "4",
    minCredits: "4",
    nupaths: [],
    nupathNames: [],
    prereqs: {},
    coreqs: {},
    postreqs: {},
    totalSections: 1,
    sectionsWithSeats: 1,
    campus: ["Boston"],
    classType: ["Lecture"],
    honors: false,
    score: 0,
    ...partial,
  };
}

export function courseDetail(
  partial: Partial<Course> &
    Pick<Course, "id" | "name" | "subjectCode" | "courseNumber">,
): Course {
  return {
    subject: 1,
    register: `${partial.subjectCode} ${partial.courseNumber}`,
    description: `${partial.name} covers the listed topics in detail.`,
    minCredits: "4",
    maxCredits: "4",
    prereqs: {},
    coreqs: {},
    postreqs: {},
    updatedAt: new Date("2026-01-01T00:00:00Z"),
    nupaths: [],
    nupathNames: [],
    ...partial,
  };
}

export function sectionRow(
  partial: Partial<Section> & Pick<Section, "id" | "crn">,
): Section {
  return {
    faculty: "Smith, Ada",
    campus: "Boston",
    honors: false,
    classType: "Lecture",
    seatRemaining: 8,
    seatCapacity: 40,
    waitlistRemaining: 10,
    waitlistCapacity: 10,
    meetingTimes: [
      {
        days: [1, 3, 5],
        startTime: 930,
        endTime: 1045,
        room: {
          id: 1,
          number: "101",
          building: { id: 1, name: "Snell" },
        },
      },
    ],
    ...partial,
  };
}

export const subjects: Subject[] = [
  { id: 1, code: "CS", name: "Computer Science" },
  { id: 2, code: "MATH", name: "Mathematics" },
];

export const nupaths: Nupath[] = [
  { id: 1, short: "AD", code: "NU Core AD", name: "Analyzing and Using Data" },
  {
    id: 2,
    short: "ND",
    code: "NU Core ND",
    name: "Natural and Designed World",
  },
];

export const campuses: Campus[] = [
  { id: 1, name: "Boston", code: "BOS", group: "US" },
  { id: 2, name: "Online", code: "ONL", group: "Online" },
];

export function sampleCourses(): CourseSearchResult[] {
  return [
    courseRow({
      id: 1,
      name: "Algorithms and Data",
      subjectCode: "CS",
      courseNumber: "3000",
      nupaths: ["AD"],
      nupathNames: ["Analyzing and Using Data"],
      prereqs: {
        type: "and",
        items: [
          { subject: "CS", courseNumber: "2500" },
          { subject: "CS", courseNumber: "2510" },
        ],
      },
      faculty: ["Smith, Ada", "Lee, Jin"] as unknown as string,
      totalSections: 2,
      sectionsWithSeats: 1,
    }),
    courseRow({
      id: 2,
      name: "Object-Oriented Design",
      subjectCode: "CS",
      courseNumber: "3500",
      honors: true,
      sectionsWithSeats: 0,
      totalSections: 1,
      faculty: "Nguyen, Minh",
    }),
    courseRow({
      id: 3,
      name: "Fundamentals of Computer Science",
      subjectCode: "CS",
      courseNumber: "2500",
      campus: ["Online"],
      classType: ["Online"],
      nupaths: ["ND"],
      minCredits: "1",
      maxCredits: "4",
    }),
    courseRow({
      id: 4,
      name: "Calculus 1",
      subjectCode: "MATH",
      courseNumber: "1341",
      campus: ["Boston"],
    }),
  ];
}

export function sampleDetails(): Course[] {
  return sampleCourses().map((course) =>
    courseDetail({
      id: course.id,
      name: course.name,
      subjectCode: course.subjectCode,
      courseNumber: course.courseNumber,
      minCredits: course.minCredits,
      maxCredits: course.maxCredits,
      nupaths: course.nupaths,
      nupathNames: course.nupathNames,
      prereqs: course.prereqs,
      coreqs: course.coreqs,
      description:
        course.id === 1
          ? `${"A".repeat(700)}`
          : `${course.name} covers the listed topics.`,
    }),
  );
}

export function sampleSections(): Record<number, Section[]> {
  return {
    1: [
      sectionRow({ id: 11, crn: "10001" }),
      sectionRow({
        id: 12,
        crn: "10002",
        meetingTimes: [{ days: [2, 4], startTime: 1330, endTime: 1445 }],
      }),
    ],
    2: [
      sectionRow({
        id: 21,
        crn: "20001",
        faculty: "Nguyen, Minh",
        honors: true,
        seatRemaining: 0,
        meetingTimes: [{ days: [1, 3, 5], startTime: 1000, endTime: 1115 }],
      }),
    ],
    3: [
      sectionRow({
        id: 31,
        crn: "30001",
        campus: "Online",
        classType: "Online",
        meetingTimes: [],
      }),
    ],
    4: [sectionRow({ id: 41, crn: "40001", faculty: "Patel, Rae" })],
  };
}

export function memoryCatalog(
  options: {
    terms?: GroupedTerms;
    courses?: CourseSearchResult[];
    details?: Course[];
    sections?: Record<number, Section[]>;
    onSections?: (courseId: number) => void;
  } = {},
): CatalogSource {
  const terms = options.terms ?? sampleTerms();
  const courses = options.courses ?? sampleCourses();
  const details = options.details ?? sampleDetails();
  const sections = options.sections ?? sampleSections();
  return {
    getTerms: async () => terms,
    getAllCoursesForTerm: async () => courses,
    getCourseByRegister: async (_term, subject, number) =>
      details.find(
        (course) =>
          course.subjectCode === subject && course.courseNumber === number,
      ),
    getSectionsByCourseId: async (courseId) => {
      options.onSections?.(courseId);
      return sections[courseId] ?? [];
    },
    getSubjects: async () => subjects,
    getNupaths: async () => nupaths,
    getCampuses: async () => campuses,
  };
}
