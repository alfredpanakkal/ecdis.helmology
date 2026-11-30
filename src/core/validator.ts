// Route validation. Flags problems; never corrects, clamps or defaults.
import type { ConversionWarning, Route } from './model';
import { isValidCoord } from './geodetic';

export function validateRoute(route: Route): ConversionWarning[] {
  const warnings: ConversionWarning[] = [];
  const wps = route.waypoints;

  if (wps.length < 2) {
    warnings.push({
      code: 'TOO_FEW_WAYPOINTS',
      severity: 'error',
      message: `Route has ${wps.length} waypoint(s). At least 2 are required.`,
    });
  }

  wps.forEach((wp, idx) => {
    if (!Number.isFinite(wp.lat) || !isValidCoord(wp.lat, false)) {
      warnings.push({
        code: 'LAT_OUT_OF_RANGE',
        severity: 'error',
        waypointIndex: idx,
        field: 'lat',
        message: `Waypoint ${idx + 1} (${wp.name}): latitude ${String(wp.lat)} is out of range [-90, 90] or not a number.`,
      });
    }
    if (!Number.isFinite(wp.lon) || !isValidCoord(wp.lon, true)) {
      warnings.push({
        code: 'LON_OUT_OF_RANGE',
        severity: 'error',
        waypointIndex: idx,
        field: 'lon',
        message: `Waypoint ${idx + 1} (${wp.name}): longitude ${String(wp.lon)} is out of range [-180, 180] or not a number.`,
      });
    }

    if (wp.turnRadiusNm !== undefined && wp.turnRadiusNm < 0) {
      warnings.push({
        code: 'NEGATIVE_TURN_RADIUS',
        severity: 'error',
        waypointIndex: idx,
        field: 'turnRadiusNm',
        message: `Waypoint ${idx + 1} (${wp.name}): turn radius is negative (${String(wp.turnRadiusNm)}).`,
      });
    }

    const leg = wp.leg;
    if (leg) {
      if (leg.portsideXtdNm !== undefined && leg.portsideXtdNm < 0) {
        warnings.push({
          code: 'NEGATIVE_XTD',
          severity: 'error',
          waypointIndex: idx,
          field: 'portsideXtdNm',
          message: `Waypoint ${idx + 1} (${wp.name}): portside XTD is negative.`,
        });
      }
      if (leg.starboardXtdNm !== undefined && leg.starboardXtdNm < 0) {
        warnings.push({
          code: 'NEGATIVE_XTD',
          severity: 'error',
          waypointIndex: idx,
          field: 'starboardXtdNm',
          message: `Waypoint ${idx + 1} (${wp.name}): starboard XTD is negative.`,
        });
      }
      if (
        leg.speedMinKn !== undefined && leg.speedMaxKn !== undefined &&
        leg.speedMinKn > leg.speedMaxKn
      ) {
        warnings.push({
          code: 'SPEED_RANGE_INVERTED',
          severity: 'error',
          waypointIndex: idx,
          field: 'speedMinKn',
          message: `Waypoint ${idx + 1} (${wp.name}): speedMin (${String(leg.speedMinKn)}) is greater than speedMax (${String(leg.speedMaxKn)}).`,
        });
      }
    }

    // Consecutive duplicate positions (warning, not error).
    const prev = idx > 0 ? wps[idx - 1] : undefined;
    if (
      prev !== undefined &&
      Number.isFinite(wp.lat) && Number.isFinite(wp.lon) &&
      wp.lat === prev.lat && wp.lon === prev.lon
    ) {
      warnings.push({
        code: 'DUPLICATE_POSITION',
        severity: 'warning',
        waypointIndex: idx,
        message: `Waypoint ${idx + 1} (${wp.name}) duplicates the position of waypoint ${idx}.`,
      });
    }
  });

  return warnings;
}
