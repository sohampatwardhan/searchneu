import assert from "node:assert/strict";
import { test } from "node:test";
import { memoryCatalog } from "./fixtures";
import { TOOL_NAMES, callSearchneuTool } from "./server";

const catalog = memoryCatalog();

function json(text: string) {
  return JSON.parse(text) as Record<string, unknown>;
}

test("every tool returns a usable payload", async () => {
  const terms = await callSearchneuTool(catalog, "list_terms", {});
  assert.equal(terms.isError, undefined);
  const termBody = json(terms.text);
  assert.equal(
    (termBody.terms as { neu: { code: string }[] }).neu[1]?.code,
    "2027301",
  );

  const subjects = await callSearchneuTool(catalog, "list_subjects", {});
  assert.match(subjects.text, /Computer Science/);
  const paths = await callSearchneuTool(catalog, "list_nupaths", {});
  assert.match(paths.text, /"AD"/);

  const search = await callSearchneuTool(catalog, "search_courses", {
    query: "algorithms",
    term: "Spring 2027",
  });
  assert.equal(search.isError, undefined);
  const searchBody = json(search.text);
  assert.equal(searchBody.page, 1);
  assert.equal(searchBody.pageSize, 20);
  const results = searchBody.results as { register: string; prereqs: string }[];
  assert.equal(results[0]?.register, "CS 3000");
  assert.match(results[0]?.prereqs ?? "", /CS 2500 AND CS 2510/);

  const course = await callSearchneuTool(catalog, "get_course", {
    course: "cs3000",
  });
  const courseBody = json(course.text);
  const detail = courseBody.course as { description: string; credits: string };
  assert.equal(detail.credits, "4");
  assert.equal(detail.description.endsWith("…"), true);

  const sections = await callSearchneuTool(catalog, "get_sections", {
    course: "CS 3000",
    crn: "10002",
  });
  const sectionBody = json(sections.text);
  const listed = sectionBody.sections as {
    crn: string;
    meetings: { days: string }[];
  }[];
  assert.equal(listed.length, 1);
  assert.equal(listed[0]?.crn, "10002");
  assert.equal(listed[0]?.meetings[0]?.days, "Tue Thu");

  const compared = await callSearchneuTool(catalog, "compare_courses", {
    courses: ["CS 3000", "CS 3500"],
  });
  const comparedBody = json(compared.text);
  assert.equal((comparedBody.courses as unknown[]).length, 2);
  assert.equal("description" in (comparedBody.courses as object[])[0], false);
  assert.match(String(comparedBody.note), /compare_sections/);

  const clashes = await callSearchneuTool(catalog, "compare_sections", {
    sections: [
      { course: "CS 3000", crn: "10001" },
      { course: "CS 3500", crn: "20001" },
    ],
  });
  const clashBody = json(clashes.text);
  assert.equal(clashBody.compatible, false);
  assert.equal((clashBody.clashes as { day: string }[])[0]?.day, "Monday");

  assert.equal(TOOL_NAMES.length, 8);
});

test("online as the whole query filters, and a missing course names search_courses", async () => {
  const online = await callSearchneuTool(catalog, "search_courses", {
    query: "online",
  });
  const body = json(online.text);
  assert.deepEqual(
    (body.results as { register: string }[]).map((course) => course.register),
    ["CS 2500"],
  );

  const missing = await callSearchneuTool(catalog, "get_course", {
    course: "CS 9999",
  });
  assert.equal(missing.isError, true);
  assert.match(missing.text, /search_courses/);

  const crn = await callSearchneuTool(catalog, "get_sections", {
    course: "CS 3000",
    crn: "999999",
  });
  assert.equal(crn.isError, true);
  assert.match(crn.text, /10001/);
});

test("an unknown tool and a bad page size are tool errors", async () => {
  const unknown = await callSearchneuTool(catalog, "get_section_details", {});
  assert.equal(unknown.isError, true);
  const size = await callSearchneuTool(catalog, "search_courses", {
    pageSize: 80,
  });
  assert.equal(size.isError, true);
  assert.match(size.text, /50/);
});
