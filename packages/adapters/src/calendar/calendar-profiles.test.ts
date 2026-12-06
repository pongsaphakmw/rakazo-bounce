import type { CalendarToolProfile } from "@rakazo/adapter-kit";
import { describe, expect, it } from "vitest";
import { CALENDAR_PROFILES, matchCalendarProfile } from "./calendar-profiles.js";

const profile = (id: string, fits: boolean) =>
  ({ id, matches: () => fits }) as unknown as CalendarToolProfile;

describe("matchCalendarProfile", () => {
  it("knows no server kind until a provider adds one", () => {
    expect(CALENDAR_PROFILES).toEqual([]);
    expect(matchCalendarProfile([{ name: "list_events" }])).toBeUndefined();
  });

  it("returns the first profile that fits", () => {
    const profiles = [profile("a", false), profile("b", true), profile("c", true)];
    expect(matchCalendarProfile([], profiles)?.id).toBe("b");
  });
});
