import assert from "node:assert/strict";
import { test } from "node:test";
import {
  facultyList,
  formatCredits,
  formatRequisite,
  formatTime,
  summarizeDetailedCourse,
  summarizeSection,
  trimDescription,
} from "./format";
import { courseDetail, sectionRow } from "./fixtures";

test("formats credits, times, and faculty from a string or an array", () => {
  assert.equal(formatCredits("4", "4.0"), "4");
  assert.equal(formatCredits("1", "4"), "1-4");
  assert.equal(formatTime(0), "12:00 AM");
  assert.equal(formatTime(930), "9:30 AM");
  assert.equal(formatTime(1200), "12:00 PM");
  assert.equal(formatTime(1430), "2:30 PM");
  assert.deepEqual(facultyList("Smith, Ada"), ["Smith, Ada"]);
  assert.deepEqual(facultyList(["Lee, Jin", "Smith, Ada"]), [
    "Lee, Jin",
    "Smith, Ada",
  ]);
});

test("formats a prerequisite tree", () => {
  assert.equal(formatRequisite({}), "none");
  assert.equal(
    formatRequisite({
      type: "and",
      items: [
        { subject: "CS", courseNumber: "2500" },
        {
          type: "or",
          items: [
            { subject: "CS", courseNumber: "1800" },
            { name: "AP Calculus", score: 4 },
          ],
        },
      ],
    }),
    "(CS 2500 AND (CS 1800 OR AP Calculus 4))",
  );
});

test("trims descriptions and summarizes a section", () => {
  assert.equal(trimDescription("A".repeat(600)).length, 600);
  assert.equal(trimDescription("A".repeat(601)).endsWith("…"), true);
  const summary = summarizeSection(sectionRow({ id: 1, crn: "10001" }));
  assert.equal(summary.crn, "10001");
  assert.deepEqual(summary.seats, { remaining: 8, capacity: 40 });
  assert.equal(summary.meetings[0]?.days, "Mon Wed Fri");
  assert.equal(summary.meetings[0]?.start, "9:30 AM");
  assert.equal(summary.meetings[0]?.where, "Snell 101");

  const detail = summarizeDetailedCourse(
    courseDetail({
      id: 1,
      name: "Algorithms",
      subjectCode: "CS",
      courseNumber: "3000",
      description: "short",
    }),
    [sectionRow({ id: 1, crn: "10001", seatRemaining: 0 })],
  );
  assert.equal(detail.sectionsWithSeats, 0);
  assert.equal(detail.description, "short");
  assert.deepEqual(detail.campuses, ["Boston"]);
});
