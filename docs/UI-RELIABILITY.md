# Frontend reliability checks

These checks require a browser; the automated Node/Vitest suite cannot verify
MapLibre lifecycle behavior or mobile browser interactions.

## Map lifecycle and route state

- Convert a route while the map is still loading; confirm only the latest route
  is drawn after the map load event.
- Convert a second route; confirm the existing GeoJSON source updates and the
  map refits to the new route.
- Convert a route containing one valid waypoint; confirm the map centers on it
  without an extreme zoom.
- Convert a route with invalid coordinates or no valid positions; confirm the
  previous route line is cleared.
- Trigger a failed conversion after a successful one; confirm stale route data
  and stale download output are not available.

## File selection and asynchronous conversion

- Start a conversion, then select a different file before it finishes.
- Confirm the earlier result cannot replace the newly selected file's state.
- Confirm Download stays disabled until the current file has converted
  successfully.
- Select a new file after a successful conversion; confirm the previous
  download is cleared.

## Device and privacy checks

- Test at 360 px mobile width and desktop width.
- Verify drag-and-drop and file-picker flows.
- Convert a route with the Network tab open; confirm no request contains the
  uploaded route-file bytes.
- Verify offline PWA load and inspect the CSP console for errors.

## Nautical map coordinates

- Move the pointer over the route map; confirm the displayed position updates
  in degrees and decimal minutes with the correct hemispheres.
- Click or tap the map; confirm the selected position remains visible after
  the pointer leaves the map.
- Copy the displayed position; confirm the clipboard contains the visible
  coordinate string.
- Deny clipboard permission or test an insecure context; confirm the button
  visibly reports unavailable/failed and no unhandled error is thrown.
- Pan across a wrapped world copy near the anti-meridian; confirm displayed
  longitude remains within the canonical geographic range.
- Confirm the coordinate readout itself is not a live region, so pointer
  movement is not announced continuously; only a map click is announced once.
- If the pointer moves while a copy operation is pending, confirm the button
  does not show the new position as copied unless that exact value was copied.
