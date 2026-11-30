import { formatDayName, formatTime } from "./format";

export interface ScheduledMeeting {
  days: number[];
  startTime: number;
  endTime: number;
}

export interface ScheduledSection {
  register: string;
  crn: string;
  meetings: ScheduledMeeting[];
}

export interface Clash {
  a: { register: string; crn: string };
  b: { register: string; crn: string };
  day: string;
  overlap: { start: string; end: string };
}

/**
 * Two meetings clash when they share a day and the ranges overlap.
 * A meeting that ends at the minute the next one starts does not clash.
 */
export function findClashes(sections: ScheduledSection[]): Clash[] {
  const clashes: Clash[] = [];
  for (let i = 0; i < sections.length; i++) {
    for (let j = i + 1; j < sections.length; j++) {
      clashes.push(...pairClashes(sections[i], sections[j]));
    }
  }
  return clashes;
}

export function meetingsClash(
  left: ScheduledMeeting,
  right: ScheduledMeeting,
): boolean {
  if (!(left.startTime < right.endTime && right.startTime < left.endTime)) {
    return false;
  }
  return left.days.some((day) => right.days.includes(day));
}

function pairClashes(left: ScheduledSection, right: ScheduledSection): Clash[] {
  const clashes: Clash[] = [];
  for (const leftMeeting of left.meetings) {
    for (const rightMeeting of right.meetings) {
      if (!(
        leftMeeting.startTime < rightMeeting.endTime &&
        rightMeeting.startTime < leftMeeting.endTime
      )) {
        continue;
      }
      const start = Math.max(leftMeeting.startTime, rightMeeting.startTime);
      const end = Math.min(leftMeeting.endTime, rightMeeting.endTime);
      if (start >= end) continue;
      const days = leftMeeting.days
        .filter((day) => rightMeeting.days.includes(day))
        .sort((a, b) => a - b);
      for (const day of days) {
        clashes.push({
          a: { register: left.register, crn: left.crn },
          b: { register: right.register, crn: right.crn },
          day: formatDayName(day),
          overlap: { start: formatTime(start), end: formatTime(end) },
        });
      }
    }
  }
  return clashes;
}
