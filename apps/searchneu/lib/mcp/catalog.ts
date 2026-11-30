import type {
  Campus,
  Course,
  CourseSearchResult,
  GroupedTerms,
  Nupath,
  Section,
  Subject,
} from "@/lib/catalog/types";

/**
 * Read-only catalog surface the MCP tools are allowed to use.
 * Production wires this to the DAL. Tests pass a fake.
 */
export interface CatalogSource {
  getTerms(): Promise<GroupedTerms>;
  getAllCoursesForTerm(termCode: string): Promise<CourseSearchResult[]>;
  getCourseByRegister(
    term: string,
    subjectCode: string,
    courseNumber: string,
  ): Promise<Course | undefined>;
  getSectionsByCourseId(courseId: number): Promise<Section[]>;
  getSubjects(): Promise<Subject[]>;
  getNupaths(): Promise<Nupath[]>;
  getCampuses(): Promise<Campus[]>;
}
