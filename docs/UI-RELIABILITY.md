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

## Nautical coordinate readout

- Move the pointer over the map; confirm latitude/longitude are shown in DMM.
- Tap a map position on a touch device; confirm the selected position is shown.
- Copy the displayed coordinate and paste it into a plain-text field.
- Move the pointer outside the map; confirm the readout resets and Copy is disabled.
- Check north/south and east/west positions, plus values close to a minute-rounding boundary.
