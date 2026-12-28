/** How long it takes to get from one venue to another on Kent Ridge, and which back-to-back lessons
 * leave too little time for it. Places come from shared/data/travel.json (`npm run update-travel`).
 *
 * A trip is the quicker of walking straight there and walk + wait + ride + walk on any one shuttle
 * bus service. Distances are straight lines × 1.3 for the paths' bends; walking 80 m a minute, the
 * bus 300 m a minute with its stops; the wait half the time between buses at that hour. A lesson
 * lets out about 10 minutes before its end, so a gap of g minutes leaves g + 10 to get there. */
import data from '../../shared/data/travel.json';
import { shareWeek, type Lesson } from './timetable';

type Place = [number, number];
const BENDS = 1.3, WALK = 80, BUS = 300, LETS_OUT = 10;
const venues = data.venues as Record<string, number[]> as Record<string, Place>;
const stops = data.stops as Record<string, number[]> as Record<string, Place>;
const services = data.services as Record<string, { loop?: boolean; every?: number; stops: string[] }>;

const metres = ([a, b]: Place, [c, d]: Place) => {
  const r = Math.PI / 180, x = (d - b) * r * Math.cos(((a + c) / 2) * r), y = (c - a) * r;
  return Math.hypot(x, y) * 6_371_000 * BENDS;
};
const walk = (a: Place, b: Place) => metres(a, b) / WALK;

/** Minutes between buses of a service on a day (0 = Monday) at a time; none: it doesn't run then. */
const headway = (s: { every?: number }, day: number, at: number): number | undefined => {
  const h = data.headway;
  if (s.every) return day < 5 ? s.every : undefined;
  if (day === 6) return h.sunday;
  if (day === 5) return at >= h.evening ? h.saturday.evening : h.saturday.day;
  return at >= h.evening ? h.weekday.evening : h.peak.some(([a, b]) => at >= a && at < b) ? h.weekday.peak : h.weekday.offPeak;
};

/** Minutes from one venue to another, leaving on a day at a time; undefined for a venue with no known place. */
export const travelMinutes = (from: string, to: string, day: number, at: number): number | undefined => {
  const a = venues[from], b = venues[to];
  if (!a || !b) return undefined;
  let best = walk(a, b);
  for (const s of Object.values(services)) {
    const gap = headway(s, day, at);
    if (gap === undefined) continue;
    const route = s.stops.map((n) => stops[n]), n = route.length;
    for (let i = 0; i < n; i++) {
      const toStop = walk(a, route[i]) + gap / 2;
      if (toStop >= best) continue;
      let ride = 0;
      for (let k = 1; k < (s.loop ? n : n - i); k++) {
        ride += metres(route[(i + k - 1) % n], route[(i + k) % n]) / BUS;
        best = Math.min(best, toStop + ride + walk(route[(i + k) % n], b));
      }
    }
  }
  return Math.round(best);
};

/** Each lesson and the next one after it that day (in a week they share) that's too far to reach in
 * time, with the minutes the trip takes. Lessons that overlap are clashes, not trips. */
export const tightTravel = (lessons: Lesson[]): [Lesson, Lesson, number][] => {
  const out: [Lesson, Lesson, number][] = [];
  for (const a of lessons) {
    const next = lessons.filter((b) => b !== a && b.day === a.day && b.start >= a.end && shareWeek(a.weeks, b.weeks))
      .sort((x, y) => x.start - y.start)[0];
    if (!next || next.venue === a.venue) continue;
    const t = travelMinutes(a.venue, next.venue, a.day, a.end);
    if (t !== undefined && t > next.start - a.end + LETS_OUT) out.push([a, next, t]);
  }
  return out;
};
