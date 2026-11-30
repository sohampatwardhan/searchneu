import type { CatalogSource } from "./catalog";

export const CACHE_TTL = {
  /** Course list for one term. */
  courses: 10 * 60 * 1000,
  /** Sections for one course. */
  sections: 3 * 60 * 1000,
  /** Terms, subjects, NUpaths, and campuses. */
  reference: 60 * 60 * 1000,
} as const;

interface Entry {
  value: unknown;
  expires: number;
}

/**
 * Process-local TTL map. Serverless instances do not share it.
 * `now` is injectable so tests can expire entries without waiting.
 */
export class TtlCache {
  private readonly entries = new Map<string, Entry>();

  constructor(private readonly now: () => number = () => Date.now()) {}

  get<T>(key: string): T | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (this.now() >= entry.expires) {
      this.entries.delete(key);
      return undefined;
    }
    return entry.value as T;
  }

  set<T>(key: string, value: T, ttlMs: number): void {
    this.entries.set(key, { value, expires: this.now() + ttlMs });
  }
}

async function remember<T>(
  cache: TtlCache,
  key: string,
  ttlMs: number,
  load: () => Promise<T>,
): Promise<T> {
  const hit = cache.get<T>(key);
  if (hit !== undefined) return hit;
  const value = await load();
  cache.set(key, value, ttlMs);
  return value;
}

/**
 * Cache catalog reads at the source boundary. Individual course lookups are
 * not cached; the term course list and the section list are.
 */
export function cacheCatalog(
  source: CatalogSource,
  cache: TtlCache,
): CatalogSource {
  return {
    getTerms: () =>
      remember(cache, "terms", CACHE_TTL.reference, () => source.getTerms()),
    getSubjects: () =>
      remember(cache, "subjects", CACHE_TTL.reference, () =>
        source.getSubjects(),
      ),
    getNupaths: () =>
      remember(cache, "nupaths", CACHE_TTL.reference, () =>
        source.getNupaths(),
      ),
    getCampuses: () =>
      remember(cache, "campuses", CACHE_TTL.reference, () =>
        source.getCampuses(),
      ),
    getAllCoursesForTerm: (termCode) =>
      remember(cache, `courses:${termCode}`, CACHE_TTL.courses, () =>
        source.getAllCoursesForTerm(termCode),
      ),
    getSectionsByCourseId: (courseId) =>
      remember(cache, `sections:${courseId}`, CACHE_TTL.sections, () =>
        source.getSectionsByCourseId(courseId),
      ),
    getCourseByRegister: (term, subjectCode, courseNumber) =>
      source.getCourseByRegister(term, subjectCode, courseNumber),
  };
}
