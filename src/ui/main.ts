// UI shell. Plain TypeScript, no framework. All conversion work happens in
// the worker; nothing here parses route files.
import './styles.css';
import maplibregl, { type LngLatLike } from 'maplibre-gl';
import type { FeatureCollection, LineString } from 'geojson';
import { convertRoute } from '../worker/client';
import { formatDmm, formatPositionDisplay } from '../core/geodetic';
import { splitValidWaypointSegments } from '../core/route-segments';
import type { ConversionWarning, FormatId, Route } from '../core/model';

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element #${id}`);
  return el as T;
};

// Theme cycling: light -> dark -> night, persisted. Token-based themes only;
// components never read raw hex values.
const THEMES = ['light', 'dark', 'night'] as const;
type Theme = (typeof THEMES)[number];
const THEME_LABEL: Record<Theme, string> = { light: 'Light', dark: 'Dark', night: 'Night' };
const themeToggle = $('theme-toggle');
const themeName = $('theme-name');

function applyTheme(theme: Theme) {
  document.documentElement.setAttribute('data-theme', theme);
  themeName.textContent = THEME_LABEL[theme];
  try {
    localStorage.setItem('ecdis-theme', theme);
  } catch {
    /* storage unavailable: theme just resets next visit */
  }
}
function getStoredTheme(): Theme {
  try {
    const t = localStorage.getItem('ecdis-theme');
    if (t && THEMES.includes(t as Theme)) return t as Theme;
  } catch {
    /* storage unavailable */
  }
  return 'light';
}
applyTheme(getStoredTheme());
themeToggle.addEventListener('click', () => {
  const current = (document.documentElement.getAttribute('data-theme') ?? 'light') as Theme;
  applyTheme(THEMES[(THEMES.indexOf(current) + 1) % THEMES.length]);
});

const dropzone = $('dropzone');
const fileInput = $('file-input') as HTMLInputElement;
const convertBtn = $('convert') as HTMLButtonElement;
const downloadBtn = $('download') as HTMLButtonElement;
const results = $('results');
const warningsUl = $('warnings');
const tableBody = document.querySelector('#wp-table tbody') as HTMLTableSectionElement;
const statsP = $('stats');
const mapDiv = $('map');
const mapCoordinates = $('map-coordinates');
const copyMapCoordinates = $('copy-map-coordinates') as HTMLButtonElement;
const mapCoordinateAnnouncement = $('map-coordinate-announcement');
const sourceFormat = $('source-format') as HTMLSelectElement;
const targetFormat = $('target-format') as HTMLSelectElement;
const rtzVersion = $('rtz-version') as HTMLSelectElement;
const densifyStep = $('densify-step') as HTMLInputElement;

let currentFile: File | null = null;
let currentOutput: { bytes: Uint8Array; filename: string; mimeType: string } | null = null;
let currentMapCoordinates: string | null = null;

function updateMapCoordinate(lat: number, lon: number, announceSelection = false) {
  const formatted = formatPositionDisplay(lat, lon);
  const nextCoordinates = formatted === 'N/A' ? null : formatted;
  const coordinateChanged = nextCoordinates !== currentMapCoordinates;

  currentMapCoordinates = nextCoordinates;
  if (mapCoordinates.textContent !== formatted) {
    mapCoordinates.textContent = formatted;
  }
  if (coordinateChanged) {
    copyMapCoordinates.disabled = currentMapCoordinates === null;
    copyMapCoordinates.textContent = 'Copy';
  }

  if (announceSelection && currentMapCoordinates) {
    mapCoordinateAnnouncement.textContent = `Selected map position: ${formatted}`;
  }
}

copyMapCoordinates.addEventListener('click', async () => {
  const coordinates = currentMapCoordinates;
  if (!coordinates) return;

  if (!navigator.clipboard?.writeText) {
    copyMapCoordinates.textContent = 'Unavailable';
    mapCoordinateAnnouncement.textContent = 'Clipboard access is unavailable in this browser context.';
    return;
  }

  try {
    await navigator.clipboard.writeText(coordinates);
    if (currentMapCoordinates === coordinates) {
      copyMapCoordinates.textContent = 'Copied';
    }
    mapCoordinateAnnouncement.textContent = `Copied ${coordinates} to the clipboard.`;
  } catch {
    if (currentMapCoordinates === coordinates) {
      copyMapCoordinates.textContent = 'Copy failed';
    }
    mapCoordinateAnnouncement.textContent = 'Could not copy coordinates. Check clipboard permissions.';
  }
});

// Dropzone: click and drag, 44px touch target respected via styles.
dropzone.addEventListener('click', () => fileInput.click());
dropzone.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') fileInput.click();
});
dropzone.addEventListener('dragover', (e) => {
  e.preventDefault();
  dropzone.classList.add('drag');
});
dropzone.addEventListener('dragleave', () => dropzone.classList.remove('drag'));
dropzone.addEventListener('drop', (e) => {
  e.preventDefault();
  dropzone.classList.remove('drag');
  const file = e.dataTransfer?.files[0];
  if (file) setFile(file);
});
fileInput.addEventListener('change', () => {
  if (fileInput.files?.[0]) setFile(fileInput.files[0]);
});

function setFile(file: File) {
  currentFile = file;
  currentOutput = null;
  downloadBtn.disabled = true;
  results.hidden = true;
  $('dropzone-title').textContent = file.name;
}

function renderWarnings(warnings: ConversionWarning[]) {
  warningsUl.innerHTML = '';
  const order = { error: 0, warning: 1, info: 2 } as const;
  const sorted = [...warnings].sort((a, b) => order[a.severity] - order[b.severity]);
  for (const w of sorted) {
    const li = document.createElement('li');
    li.className = w.severity;
    li.textContent = w.message;
    warningsUl.appendChild(li);
  }
}

let map: maplibregl.Map | null = null;
let mapReady = false;
let pendingGeojson: FeatureCollection<LineString> = { type: 'FeatureCollection', features: [] };
let pendingCoords: Array<[number, number]> = [];

function applyRouteToMap() {
  if (!map || !mapReady) return;

  const source = map.getSource('route') as maplibregl.GeoJSONSource | undefined;
  if (source) {
    source.setData(pendingGeojson);
  } else {
    map.addSource('route', { type: 'geojson', data: pendingGeojson });
    map.addLayer({
      id: 'route-line',
      type: 'line',
      source: 'route',
      paint: { 'line-color': '#2F6B4F', 'line-width': 2 },
    });
  }

  if (pendingCoords.length === 0) return;

  const first = pendingCoords[0];
  const hasExtent = pendingCoords.some(([lon, lat]) => lon !== first[0] || lat !== first[1]);
  if (pendingCoords.length > 1 && hasExtent) {
    const bounds = new maplibregl.LngLatBounds();
    for (const coord of pendingCoords) bounds.extend(coord);
    map.fitBounds(bounds, { padding: 40, maxZoom: 12 });
  } else {
    map.easeTo({ center: first as LngLatLike, zoom: 7 });
  }
}

function renderMap(route: Route) {
  const segments = splitValidWaypointSegments(route.waypoints);
  pendingCoords = segments.flat();
  pendingGeojson = {
    type: 'FeatureCollection',
    features: segments
      .filter((segment) => segment.length >= 2)
      .map((coordinates) => ({
        type: 'Feature' as const,
        properties: {},
        geometry: { type: 'LineString' as const, coordinates },
      })),
  };

  if (pendingCoords.length === 0 && !map) return;

  if (!map) {
    map = new maplibregl.Map({
      container: mapDiv,
      style: {
        version: 8,
        sources: {
          osm: {
            type: 'raster',
            tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
            tileSize: 256,
            attribution: '© OpenStreetMap contributors',
          },
        },
        layers: [{ id: 'osm', type: 'raster', source: 'osm' }],
      },
      center: (pendingCoords[0] ?? [0, 0]) as LngLatLike,
      zoom: 5,
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    map.on('mousemove', (event) => {
      // MapLibre may report a wrapped world-copy longitude outside [-180, 180].
      // wrap() selects the equivalent canonical longitude; it does not clamp it.
      const position = event.lngLat.wrap();
      updateMapCoordinate(position.lat, position.lng);
    });
    map.on('click', (event) => {
      const position = event.lngLat.wrap();
      updateMapCoordinate(position.lat, position.lng, true);
    });
    map.once('load', () => {
      mapReady = true;
      applyRouteToMap();
    });
    return;
  }

  applyRouteToMap();
}

convertBtn.addEventListener('click', async () => {
  if (!currentFile) return;
  const file = currentFile;
  currentOutput = null;
  downloadBtn.disabled = true;
  convertBtn.disabled = true;
  try {
    const step = densifyStep.value === '' ? undefined : Number(densifyStep.value);
    const result = await convertRoute(
      file,
      {
        targetFormat: targetFormat.value as FormatId,
        rtzVersion: rtzVersion.value as '1.0' | '1.2',
        densifyGcStepNm: step,
      },
      sourceFormat.value === '' ? undefined : (sourceFormat.value as FormatId),
    );
    if (currentFile !== file) return;
    currentOutput = { bytes: result.outputBytes, filename: result.filename, mimeType: result.mimeType };
    downloadBtn.disabled = false;
    results.hidden = false;
    renderWarnings(result.warnings);
    tableBody.innerHTML = '';
    for (const wp of result.route.waypoints) {
      const tr = document.createElement('tr');
      const latOk = Number.isFinite(wp.lat);
      const lonOk = Number.isFinite(wp.lon);
      tr.innerHTML =
        `<td>${wp.id}</td>` +
        `<td>${escapeHtml(wp.name)}</td>` +
        `<td>${latOk ? formatDmm(wp.lat, false) : 'invalid'}</td>` +
        `<td>${lonOk ? formatDmm(wp.lon, true) : 'invalid'}</td>`;
      tableBody.appendChild(tr);
    }
    const distOk = Number.isFinite(result.stats.totalDistanceNm);
    statsP.textContent = `${result.stats.waypointCount} waypoints` +
      (distOk ? `, ${result.stats.totalDistanceNm.toFixed(1)} NM total (spherical earth approximation)` : ', distance not computed');
    $('download-name').textContent = result.filename;
    renderMap(result.route);
  } catch (err) {
    if (currentFile !== file) return;
    currentOutput = null;
    downloadBtn.disabled = true;
    tableBody.innerHTML = '';
    statsP.textContent = '';
    $('download-name').textContent = '';
    renderMap({ meta: { routeName: '', sourceFormat: 'rtz' }, waypoints: [] });
    results.hidden = false;
    renderWarnings([{ code: 'CONVERSION_FAILED', severity: 'error', message: err instanceof Error ? err.message : 'Conversion failed.' }]);
  } finally {
    convertBtn.disabled = false;
  }
});

downloadBtn.addEventListener('click', () => {
  if (!currentOutput) return;
  const blob = new Blob([currentOutput.bytes as BlobPart], { type: currentOutput.mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = currentOutput.filename;
  a.click();
  URL.revokeObjectURL(url);
});

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
