/**
 * `npm run update-travel` writes shared/data/travel.json, what the Timetable needs to tell when two
 * lessons are too far apart for the time between them:
 * - venues: each NUSMods venue's place [lat, lon], from NUSMods' own venue list (its website data)
 * - stops: each NUS Internal Shuttle Bus stop's place, from OpenStreetMap (© OpenStreetMap
 *   contributors, ODbL), read through the Overpass API
 * - services: each service's stops in order (hand-kept from NUS's route maps, uci.nus.edu.sg; a loop
 *   comes back to its first stop) and, for a service on its own timetable, how often it comes
 * - headway: how often A1, A2, D1 and D2 come, from NUS's frequency sheet (school term weekday: peak
 *   5–8, off-peak 9–11, evening 15 minutes; Saturday 15, Saturday evening, Sunday and public holiday
 *   30). R1 and R2 come every 20 minutes (NUS's FAQ). K and P are left out (no published frequency).
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const VENUES = 'https://raw.githubusercontent.com/nusmodifications/nusmods/master/website/src/data/venues.json';
const OVERPASS = 'https://overpass-api.de/api/interpreter';

export const SERVICES: Record<string, { loop?: boolean; every?: number; stops: string[] }> = {
  A1: { loop: true, stops: ['Kent Ridge Terminal', 'LT 13', 'AS5', 'BIZ2', 'Opp TCOMS', "Prince George's Park Terminal", 'Kent Ridge Stn Exit A/NUH',
    'National University Hospital', 'Lim Seng Tjoe Building (LT 27)', 'Blk S12', 'Opposite University Health Centre', 'Yusof Ishak Hse', 'Central Library'] },
  A2: { loop: true, stops: ['Kent Ridge Terminal', 'Information Technology', 'Opp Yusof Ishak Hse', 'NUS Museums', 'University Health Centre', 'Opp University Hall',
    'Blk S17', 'Opp Kent Ridge Station Exit A', "Prince George's Park Foyer", 'TCOMS', 'Opp Hon Sui Sen Memorial Library', 'Opp NUSS', 'Ventus'] },
  D1: { loop: true, stops: ['COM3', 'Opp Hon Sui Sen Memorial Library', 'Opp NUSS', 'Ventus', 'Information Technology', 'Opp Yusof Ishak Hse', 'NUS Museums',
    'University Town', 'Yusof Ishak Hse', 'Central Library', 'LT 13', 'AS5', 'BIZ2'] },
  D2: { loop: true, stops: ['COM3', 'Opp TCOMS', "Prince George's Park Terminal", 'Kent Ridge Stn Exit A/NUH', 'Lim Seng Tjoe Building (LT 27)', 'Blk S12',
    'Opposite University Health Centre', 'NUS Museums', 'University Town', 'University Health Centre', 'Opp University Hall', 'Blk S17',
    'Opp Kent Ridge Station Exit A', "Prince George's Park Foyer", 'TCOMS'] },
  R1: { every: 20, stops: ['Kent Vale', 'NUS Museums', 'University Town', 'Yusof Ishak Hse', 'Central Library', 'LT 13', 'AS5', 'BIZ2', "Prince George's Park Terminal"] },
  R2: { every: 20, stops: ["Prince George's Park Terminal", 'Opp Hon Sui Sen Memorial Library', 'Opp NUSS', 'Ventus', 'Information Technology',
    'Opp Yusof Ishak Hse', 'University Town', 'NUS Raffles Hall', 'Kent Vale'] },
};

/** Minutes between buses; peak hours as minutes after midnight, evening from 7pm. */
const HEADWAY = { weekday: { peak: 6.5, offPeak: 10, evening: 15 }, saturday: { day: 15, evening: 30 }, sunday: 30,
  peak: [[480, 600], [720, 840], [1020, 1140]], evening: 1140 };

const at = (lat: number, lon: number): [number, number] => [+lat.toFixed(5), +lon.toFixed(5)];

/** The stops each service names, placed: a name OpenStreetMap doesn't have is an error. */
export const placeStops = (nodes: { lat: number; lon: number; tags?: { name?: string } }[]) => {
  const byName = new Map(nodes.filter((n) => n.tags?.name).map((n) => [n.tags!.name!, at(n.lat, n.lon)]));
  const names = [...new Set(Object.values(SERVICES).flatMap((s) => s.stops))];
  const missing = names.filter((n) => !byName.has(n));
  if (missing.length) throw new Error(`Not in OpenStreetMap: ${missing.join(', ')}`);
  return Object.fromEntries(names.sort().map((n) => [n, byName.get(n)!]));
};

const main = async () => {
  const venues: Record<string, { location?: { x: number; y: number } }> = await (await fetch(VENUES)).json();
  const query = '[out:json][timeout:60];relation["network"="NUS ISB"]["ref"~"^(A1|A2|D1|D2|R1|R2)$"];node(r);out;';
  const osm = await (await fetch(`${OVERPASS}?${new URLSearchParams({ data: query })}`, { headers: { 'User-Agent': 'moderated-update-travel' } })).json();
  const out = {
    venues: Object.fromEntries(Object.entries(venues).filter(([, v]) => v.location).sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => [k, at(v.location!.y, v.location!.x)])),
    stops: placeStops(osm.elements),
    services: SERVICES,
    headway: HEADWAY,
  };
  writeFileSync(join(import.meta.dirname, '../shared/data/travel.json'), `${JSON.stringify(out)}\n`);
  console.log(`${Object.keys(out.venues).length} venues, ${Object.keys(out.stops).length} stops, ${Object.keys(SERVICES).length} services`);
};

if (process.argv[1]?.endsWith('update-travel.ts')) await main();
