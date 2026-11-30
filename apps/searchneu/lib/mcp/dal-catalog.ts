import { getCampuses } from "@/lib/dal/campuses";
import { getAllCoursesForTerm } from "@/lib/dal/catalog-courses";
import { getCourseByRegister } from "@/lib/dal/courses";
import { getNupaths } from "@/lib/dal/nupaths";
import { getSectionsByCourseId } from "@/lib/dal/sections";
import { getSubjects } from "@/lib/dal/subjects";
import { getTerms } from "@/lib/dal/terms";
import { cacheCatalog, TtlCache } from "./cache";
import type { CatalogSource } from "./catalog";

const dal: CatalogSource = {
  getTerms,
  getAllCoursesForTerm,
  getCourseByRegister,
  getSectionsByCourseId,
  getSubjects,
  getNupaths,
  getCampuses,
};

/** DAL reads plus the process-local TTL cache. This is the only MCP file that imports the DAL. */
export function createDalCatalog(cache = new TtlCache()): CatalogSource {
  return cacheCatalog(dal, cache);
}
