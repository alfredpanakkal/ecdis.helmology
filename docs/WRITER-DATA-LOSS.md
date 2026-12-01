# Writer data-loss behavior

The application emits warnings when a target format cannot represent route data.

- GPX and KML do not represent XTD, turn radius, speed limits, planned speed,
  ETA, leg geometry or waypoint revision. They also drop the RTZ route author.
- Generic CSV exports waypoint name and coordinates only. It reports only the
  optional fields present in the source route that the output drops.
- The assumed Furuno CSV writer reports ETA, planned-speed, waypoint-revision
  and route-author loss. It leaves geometry blank when no leg geometry exists instead of
  inventing a Loxodrome value.

Furuno output remains UNVERIFIED until tested against exports accepted by the
relevant ECDIS models. These warnings describe application-model loss; they do
not establish compatibility with a manufacturer's file layout.
