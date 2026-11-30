import assert from "node:assert/strict";
import { test } from "node:test";
import { memoryCatalog, sampleCourses } from "./fixtures";
import {
  SECTION_SCAN_CONCURRENCY,
  SECTION_SCAN_LIMIT,
  searchCourses,
  type SearchInput,
} from "./search";

function input(partial: Partial<SearchInput> = {}): SearchInput {
  return {
    keyword: "",
    subjects: [],
    nupaths: [],
    campuses: [],
    honors: false,
    hasSeats: false,
    online: false,
    page: 1,
    pageSize: 20,
    ...partial,
  };
}

test("filters by subject, nupath, campus, honors, seats, and online", async () => {
  const catalog = memoryCatalog();
  const bySubject = await searchCourses(
    catalog,
    "2027301",
    input({ subjects: ["cs"] }),
  );
  assert.equal(bySubject.ok, true);
  if (!bySubject.ok) return;
  assert.deepEqual(
    bySubject.courses.map((course) => course.courseNumber),
    ["3000", "2500", "3500"],
  );

  const byPath = await searchCourses(
    catalog,
    "2027301",
    input({ nupaths: ["ad"] }),
  );
  assert.equal(byPath.ok && byPath.courses.length, 1);
  if (byPath.ok) assert.equal(byPath.courses[0]?.courseNumber, "3000");

  const online = await searchCourses(
    catalog,
    "2027301",
    input({ online: true }),
  );
  assert.equal(online.ok && online.courses[0]?.courseNumber, "2500");

  const honors = await searchCourses(
    catalog,
    "2027301",
    input({ honors: true }),
  );
  assert.equal(honors.ok && honors.courses[0]?.courseNumber, "3500");

  const seats = await searchCourses(
    catalog,
    "2027301",
    input({ hasSeats: true, subjects: ["CS"] }),
  );
  assert.equal(seats.ok, true);
  if (seats.ok) {
    assert.ok(seats.courses.every((course) => course.courseNumber !== "3500"));
  }

  const campus = await searchCourses(
    catalog,
    "2027301",
    input({ campuses: ["BOS"], subjects: ["MATH"] }),
  );
  assert.equal(campus.ok && campus.courses[0]?.name, "Calculus 1");
});

test("ranks a keyword and paginates", async () => {
  const found = await searchCourses(
    memoryCatalog(),
    "2027301",
    input({ keyword: "algorithms", pageSize: 20 }),
  );
  assert.equal(found.ok, true);
  if (!found.ok) return;
  assert.equal(found.courses[0]?.name, "Algorithms and Data");
  assert.equal(found.page, 1);
  assert.equal(found.total >= 1, true);

  const page = await searchCourses(
    memoryCatalog(),
    "2027301",
    input({ page: 2, pageSize: 2 }),
  );
  assert.equal(page.ok, true);
  if (!page.ok) return;
  assert.equal(page.total, sampleCourses().length);
  assert.equal(page.courses.length, 2);
});

test("rejects a page size above 50 and an unknown subject", async () => {
  const size = await searchCourses(
    memoryCatalog(),
    "2027301",
    input({ pageSize: 51 }),
  );
  assert.equal(size.ok, false);
  if (!size.ok) assert.match(size.message, /50/);

  const subject = await searchCourses(
    memoryCatalog(),
    "2027301",
    input({ subjects: ["ZZZ"] }),
  );
  assert.equal(subject.ok, false);
  if (!subject.ok) assert.match(subject.message, /list_subjects/);
});

test("a day filter keeps sections that meet every requested day", async () => {
  const result = await searchCourses(
    memoryCatalog(),
    "2027301",
    input({ days: [1, 3, 5], subjects: ["CS"] }),
  );
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(result.courses.map((course) => course.courseNumber).sort(), [
    "3000",
    "3500",
  ]);
  assert.equal(result.truncated, false);
});

test("a time window must contain every meeting", async () => {
  const morning = await searchCourses(
    memoryCatalog(),
    "2027301",
    input({ startTime: 800, endTime: 1200, subjects: ["CS"] }),
  );
  assert.equal(morning.ok, true);
  if (!morning.ok) return;
  assert.deepEqual(
    morning.courses.map((course) => course.courseNumber).sort(),
    ["3000", "3500"],
  );
});

test("stops scanning after 80 courses and limits concurrency", async () => {
  const courses = Array.from(
    { length: SECTION_SCAN_LIMIT + 1 },
    (_, index) => ({
      ...sampleCourses()[0],
      id: index + 1,
      name: `Course ${String(index).padStart(3, "0")}`,
      courseNumber: String(1000 + index),
    }),
  );
  let active = 0;
  let maxActive = 0;
  const catalog = memoryCatalog({ courses });
  const original = catalog.getSectionsByCourseId.bind(catalog);
  catalog.getSectionsByCourseId = async (courseId) => {
    active += 1;
    maxActive = Math.max(maxActive, active);
    await new Promise((resolve) => setTimeout(resolve, 5));
    active -= 1;
    return original(courseId);
  };

  const result = await searchCourses(
    catalog,
    "2027301",
    input({ days: [1, 3, 5] }),
  );
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.truncated, true);
  assert.equal(result.unscanned, 1);
  assert.equal(result.scanned, SECTION_SCAN_LIMIT);
  assert.equal(maxActive, SECTION_SCAN_CONCURRENCY);
});
