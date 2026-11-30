import assert from "node:assert/strict";
import { test } from "node:test";
import { findClashes, meetingsClash } from "./clash";

test("detects an overlap and ignores a back-to-back meeting", () => {
  assert.equal(
    meetingsClash(
      { days: [1], startTime: 900, endTime: 1100 },
      { days: [1], startTime: 1000, endTime: 1200 },
    ),
    true,
  );
  assert.equal(
    meetingsClash(
      { days: [1], startTime: 900, endTime: 1000 },
      { days: [1], startTime: 1000, endTime: 1100 },
    ),
    false,
  );
  assert.equal(
    meetingsClash(
      { days: [1, 3, 5], startTime: 930, endTime: 1045 },
      { days: [2, 4], startTime: 930, endTime: 1045 },
    ),
    false,
  );
});

test("names the shared day and the overlapping interval", () => {
  const clashes = findClashes([
    {
      register: "CS 3000",
      crn: "10001",
      meetings: [{ days: [1, 3, 5], startTime: 930, endTime: 1045 }],
    },
    {
      register: "CS 3500",
      crn: "20001",
      meetings: [{ days: [1], startTime: 1000, endTime: 1115 }],
    },
  ]);
  assert.equal(clashes.length, 1);
  assert.equal(clashes[0]?.day, "Monday");
  assert.deepEqual(clashes[0]?.overlap, {
    start: "10:00 AM",
    end: "10:45 AM",
  });
  assert.equal(clashes[0]?.a.crn, "10001");
  assert.equal(clashes[0]?.b.crn, "20001");
});
