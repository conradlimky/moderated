import { describe, expect, it } from 'vitest';
import { placeStops, SERVICES } from './update-travel';

const names = [...new Set(Object.values(SERVICES).flatMap((s) => s.stops))];

describe('placeStops', () => {
  it('places every stop the services name, by its OpenStreetMap name', () => {
    const stops = placeStops(names.map((name, i) => ({ lat: 1.29 + i / 1e4, lon: 103.77, tags: { name } })));
    expect(Object.keys(stops)).toHaveLength(names.length);
    expect(stops['COM3']).toEqual([+(1.29 + names.indexOf('COM3') / 1e4).toFixed(5), 103.77]);
  });

  it('stops on a name OpenStreetMap does not have', () => {
    expect(() => placeStops([])).toThrow(/Not in OpenStreetMap/);
  });
});
