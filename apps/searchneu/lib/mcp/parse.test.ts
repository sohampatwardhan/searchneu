import assert from "node:assert/strict";
import { test } from "node:test";
import {
  collegeOfTermCode,
  parseCourseRef,
  parseDays,
  parseTermCode,
  parseTime,
  resolveTerm,
  splitOnlineQuery,
} from "./parse";
import { sampleTerms } from "./fixtures";

test("parses course registers", () => {
  assert.deepEqual(parseCourseRef("CS 3000"), {
    subject: "CS",
    number: "3000",
    register: "CS 3000",
  });
  assert.deepEqual(parseCourseRef("cs3000")?.register, "CS 3000");
  assert.deepEqual(parseCourseRef("CS-3000")?.register, "CS 3000");
  assert.equal(parseCourseRef("algorithms"), undefined);
});

test("parses term codes and defaults a 6-digit code to part 1", () => {
  assert.deepEqual(parseTermCode("202730"), { term: "202730", part: "1" });
  assert.deepEqual(parseTermCode("2027301"), { term: "202730", part: "1" });
  assert.deepEqual(parseTermCode("202730-2"), { term: "202730", part: "2" });
  assert.equal(collegeOfTermCode("202730"), "neu");
  assert.equal(collegeOfTermCode("202734"), "cps");
  assert.equal(collegeOfTermCode("202732"), "law");
});

test("Spring 2027 prefers NEU and lists the other colleges", () => {
  const resolved = resolveTerm(sampleTerms(), "Spring 2027");
  assert.equal(resolved.ok, true);
  if (!resolved.ok) return;
  assert.equal(resolved.term.code, "2027301");
  assert.equal(resolved.term.college, "neu");
  assert.deepEqual(
    resolved.term.alternatives.map((item) => item.college).sort(),
    ["cps", "law"],
  );
});

test("a college hint selects that college", () => {
  const resolved = resolveTerm(sampleTerms(), "CPS Spring 2027");
  assert.equal(resolved.ok, true);
  if (!resolved.ok) return;
  assert.equal(resolved.term.code, "2027341");
  assert.equal(resolved.term.college, "cps");
});

test("an omitted term is the latest NEU part 1", () => {
  const resolved = resolveTerm(sampleTerms());
  assert.equal(resolved.ok, true);
  if (!resolved.ok) return;
  assert.equal(resolved.term.code, "2027301");
});

test("a 6-digit code resolves to part 1", () => {
  const resolved = resolveTerm(sampleTerms(), "202610");
  assert.equal(resolved.ok, true);
  if (!resolved.ok) return;
  assert.equal(resolved.term.code, "2026101");
  assert.equal(resolved.term.name, "Fall 2026");
});

test("parses days and times", () => {
  assert.deepEqual(parseDays("MWF"), [1, 3, 5]);
  assert.deepEqual(parseDays("Mon Wed"), [1, 3]);
  assert.deepEqual(parseDays("Th"), [4]);
  assert.deepEqual(parseDays("1,3,5"), [1, 3, 5]);
  assert.equal(parseTime("9:30"), 930);
  assert.equal(parseTime("2:00 PM"), 1400);
  assert.equal(parseTime(1430), 1430);
  assert.equal(parseTime("14:30"), 1430);
});

test("online alone is a filter and online algorithms is a keyword", () => {
  assert.deepEqual(splitOnlineQuery("online"), { online: true, keyword: "" });
  assert.deepEqual(splitOnlineQuery("online classes"), {
    online: true,
    keyword: "",
  });
  assert.deepEqual(splitOnlineQuery("online algorithms"), {
    online: false,
    keyword: "online algorithms",
  });
});
