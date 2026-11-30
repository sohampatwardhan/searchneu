import assert from "node:assert/strict";
import { test } from "node:test";
import { CACHE_TTL, TtlCache, cacheCatalog } from "./cache";
import type { CatalogSource } from "./catalog";
import { memoryCatalog, sampleCourses } from "./fixtures";

test("expires an entry at the ttl and keeps a later key", () => {
  let now = 0;
  const cache = new TtlCache(() => now);
  cache.set("courses:2027301", ["a"], CACHE_TTL.courses);
  cache.set("courses:2026101", ["b"], CACHE_TTL.reference);
  assert.deepEqual(cache.get("courses:2027301"), ["a"]);
  now = CACHE_TTL.courses - 1;
  assert.deepEqual(cache.get("courses:2027301"), ["a"]);
  now = CACHE_TTL.courses;
  assert.equal(cache.get("courses:2027301"), undefined);
  assert.deepEqual(cache.get("courses:2026101"), ["b"]);
});

test("caches course lists per term and sections for a few minutes", async () => {
  let now = 0;
  let courseReads = 0;
  let sectionReads = 0;
  const inner = memoryCatalog();
  const source: CatalogSource = {
    ...inner,
    getAllCoursesForTerm: async (term) => {
      courseReads += 1;
      assert.equal(term, "2027301");
      return sampleCourses();
    },
    getSectionsByCourseId: async (id) => {
      sectionReads += 1;
      return inner.getSectionsByCourseId(id);
    },
  };
  const cached = cacheCatalog(source, new TtlCache(() => now));
  await cached.getAllCoursesForTerm("2027301");
  await cached.getAllCoursesForTerm("2027301");
  await cached.getSectionsByCourseId(1);
  await cached.getSectionsByCourseId(1);
  assert.equal(courseReads, 1);
  assert.equal(sectionReads, 1);

  now = CACHE_TTL.sections;
  await cached.getSectionsByCourseId(1);
  assert.equal(sectionReads, 2);
  await cached.getAllCoursesForTerm("2027301");
  assert.equal(courseReads, 1);

  now = CACHE_TTL.courses;
  await cached.getAllCoursesForTerm("2027301");
  assert.equal(courseReads, 2);
});
