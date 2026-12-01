import { describe, expect, it } from 'vitest';
import { splitValidWaypointSegments } from '../route-segments';
import type { Waypoint } from '../model';

const wp = (id: number, lat: number, lon: number): Waypoint => ({
  id, name: `WP${id}`, lat, lon,
});

describe('splitValidWaypointSegments', () => {
  it('returns no segments for an empty route', () => {
    expect(splitValidWaypointSegments([])).toEqual([]);
  });

  it('retains one valid coordinate without inventing a line', () => {
    expect(splitValidWaypointSegments([wp(1, 12, 34)])).toEqual([[[34, 12]]]);
  });

  it('keeps adjacent valid waypoints in the same segment', () => {
    expect(splitValidWaypointSegments([wp(1, 1, 2), wp(2, 3, 4)])).toEqual([[[2, 1], [4, 3]]]);
  });

  it('breaks the line at invalid waypoints instead of bridging the gap', () => {
    expect(splitValidWaypointSegments([
      wp(1, 1, 2), wp(2, 91, 4), wp(3, 5, 6), wp(4, 7, 8),
    ])).toEqual([[[2, 1]], [[6, 5], [8, 7]]]);
  });

  it('does not join separate valid runs around multiple invalid points', () => {
    expect(splitValidWaypointSegments([
      wp(1, 1, 1), wp(2, 2, 2), wp(3, 181, 3), wp(4, 4, 4),
      wp(5, 5, 5), wp(6, 6, 6),
    ])).toEqual([[[1, 1], [2, 2]], [[4, 4], [5, 5], [6, 6]]]);
  });
});
