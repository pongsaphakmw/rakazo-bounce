import type {
  AppCalendarEvent,
  AppCalendarRef,
  AppCalendarSource,
  CalendarEventsInput,
  CalendarEventsOutput,
  CalendarSourcesOutput,
  CreateCalendarEventInput,
  RemoveCalendarEventInput,
  UpdateCalendarEventInput,
} from "@rakazo/contracts";
import { ClientError, zonedDateTime } from "@rakazo/core";
import type { CalendarOwner, PrismaClient, ThreadEvents } from "@rakazo/db";
import {
  calendarChangesScope,
  createCalendarEvent,
  deleteCalendarEvent,
  listCalendarEvents,
  updateCalendarEvent,
} from "@rakazo/db";

type EventTiming = AppCalendarEvent["timing"];

/** A change the calendar it names cannot make yet. */
export class CalendarUnsupportedError extends ClientError {
  constructor(message: string) {
    super("BAD_REQUEST", message, "calendar_unsupported");
    this.name = "CalendarUnsupportedError";
  }
}

const OWN_SOURCE: AppCalendarSource = {
  source: "own",
  calendars: [
    {
      ref: { source: "own" },
      name: "",
      writable: true,
      defaultVisible: true,
      supports: { recurrence: false, editOccurrence: false, removeSeries: false },
    },
  ],
};

/** The days asked for, and the instants they start and end at in the reader's zone. */
export type CalendarWindow = { from: string; to: string; start: Date; end: Date };

export function calendarWindow(input: { from: string; to: string; timeZone: string }) {
  const start = zonedDateTime(input.from, input.timeZone);
  const end = zonedDateTime(input.to, input.timeZone);
  if (!start || !end) throw new ClientError("BAD_REQUEST", "Choose a valid range of days.");
  return { from: input.from, to: input.to, start, end } satisfies CalendarWindow;
}

/** A timed event that overlaps the window's instants, or an all-day event on one of its days. */
export function inCalendarWindow(timing: EventTiming, window: CalendarWindow): boolean {
  if (timing.allDay) return timing.start < window.to && timing.end > window.from;
  return (
    Date.parse(timing.start) < window.end.getTime() &&
    Date.parse(timing.end) > window.start.getTime()
  );
}

/** Own events have no series, and connected calendars are not served yet. */
function assertOwnEvent(ref: { calendar: AppCalendarRef }, scope?: "this" | "series") {
  if (ref.calendar.source !== "own")
    throw new CalendarUnsupportedError("Connected calendars cannot be changed yet.");
  if (scope === "series")
    throw new CalendarUnsupportedError("Events in your own calendar do not repeat.");
}

const notFound = () => new ClientError("NOT_FOUND", "This event no longer exists.");

/** The calendar page's reads and writes, for one member in one Space. */
export class CalendarService {
  constructor(
    private readonly deps: {
      prisma: Pick<PrismaClient, "calendarEvent">;
      events: Pick<ThreadEvents, "publishSpaceChange">;
    },
  ) {}

  async sources(_actor: CalendarOwner): Promise<CalendarSourcesOutput> {
    return { sources: [OWN_SOURCE] };
  }

  async events(actor: CalendarOwner, input: CalendarEventsInput): Promise<CalendarEventsOutput> {
    const window = calendarWindow(input);
    const showsOwn = !input.calendars || input.calendars.some((ref) => ref.source === "own");
    const own = showsOwn ? await listCalendarEvents(this.deps.prisma, actor, window) : [];
    return { events: own.filter((event) => inCalendarWindow(event.timing, window)), sources: [] };
  }

  async createEvent(
    actor: CalendarOwner,
    input: CreateCalendarEventInput,
  ): Promise<AppCalendarEvent> {
    assertOwnEvent({ calendar: input.calendar });
    const event = await createCalendarEvent(this.deps.prisma, actor, input);
    await this.changed(actor);
    return event;
  }

  /** `occurrenceStart` on an own event is ignored: own events have no occurrences. */
  async updateEvent(
    actor: CalendarOwner,
    input: UpdateCalendarEventInput,
  ): Promise<AppCalendarEvent> {
    assertOwnEvent(input.ref, input.scope);
    const event = await updateCalendarEvent(
      this.deps.prisma,
      actor,
      input.ref.eventId,
      input.changes,
    );
    if (!event) throw notFound();
    await this.changed(actor);
    return event;
  }

  async removeEvent(actor: CalendarOwner, input: RemoveCalendarEventInput): Promise<{ ok: true }> {
    assertOwnEvent(input.ref, input.scope);
    if (!(await deleteCalendarEvent(this.deps.prisma, actor, input.ref.eventId))) throw notFound();
    await this.changed(actor);
    return { ok: true };
  }

  private changed(actor: CalendarOwner) {
    return this.deps.events.publishSpaceChange?.(
      calendarChangesScope(actor.spaceId, actor.userId),
      "calendar",
    );
  }
}
