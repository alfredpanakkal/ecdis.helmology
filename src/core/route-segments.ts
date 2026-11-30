import type { Waypoint } from './model';
import { isValidCoord } from './geodetic';

/**
 * Split route coordinates at invalid waypoints. Invalid source points remain in
 * the route model; they simply cannot be used to draw a chart line.
 */
export function splitValidWaypointSegments(
  waypoints: readonly Waypoint[],
): Array<Array<[number, number]>> {
  const segments: Array<Array<[number, number]>> = [];
  let current: Array<[number, number]> = [];

  for (const waypoint of waypoints) {
    if (!isValidCoord(waypoint.lat, false) || !isValidCoord(waypoint.lon, true)) {
      if (current.length > 0) segments.push(current);
      current = [];
      continue;
    }
    current.push([waypoint.lon, waypoint.lat]);
  }

  if (current.length > 0) segments.push(current);
  return segments;
}
