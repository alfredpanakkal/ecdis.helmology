// UI shell. Plain TypeScript, no framework. All conversion work happens in
// the worker; nothing here parses route files.
import './styles.css';
import maplibregl, { type LngLatLike } from 'maplibre-gl';
import type { FeatureCollection, LineString } from 'geojson';
import { convertRoute } from '../worker/client';
import { formatDmm } from '../core/geodetic';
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
const sourceFormat = $('source-format') as HTMLSelectElement;
const targetFormat = $('target-format') as HTMLSelectElement;
const rtzVersion = $('rtz-version') as HTMLSelectElement;
const densifyStep = $('densify-step') as HTMLInputElement;

let currentFile: File | null = null;
let currentOutput: { bytes: Uint8Array; filename: string; mimeType: string } | null = null;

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
function renderMap(route: Route) {
  const wps = route.waypoints.filter((w) => Number.isFinite(w.lat) && Number.isFinite(w.lon));
  if (wps.length === 0) return;
  if (!map) {
    map = new maplibregl.Map({
      container: mapDiv,
      style: {
        version: 8,
        sources: {
          // Confirmed public tile host; add to CSP in public/_headers.
          osm: {
            type: 'raster',
            tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
            tileSize: 256,
            attribution: '© OpenStreetMap contributors',
          },
        },
        layers: [{ id: 'osm', type: 'raster', source: 'osm' }],
      },
      center: [wps[0].lon, wps[0].lat] as LngLatLike,
      zoom: 5,
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
  }
  const coords = wps.map((w) => [w.lon, w.lat] as [number, number]);
  const src = map.getSource('route') as maplibregl.GeoJSONSource | undefined;
  const geojson: FeatureCollection<LineString> = {
    type: 'FeatureCollection',
    features: [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coords } }],
  };
  if (src) {
    src.setData(geojson);
  } else {
    map.on('load', () => {
      map!.addSource('route', { type: 'geojson', data: geojson });
      // Route line uses the single accent token, never a raw hex elsewhere.
      map!.addLayer({ id: 'route-line', type: 'line', source: 'route', paint: { 'line-color': '#2F6B4F', 'line-width': 2 } });
      map!.fitBounds(new maplibregl.LngLatBounds(coords[0], coords[coords.length - 1]), { padding: 40 });
    });
  }
}

convertBtn.addEventListener('click', async () => {
  if (!currentFile) return;
  convertBtn.disabled = true;
  try {
    const step = densifyStep.value === '' ? undefined : Number(densifyStep.value);
    const result = await convertRoute(
      currentFile,
      {
        targetFormat: targetFormat.value as FormatId,
        rtzVersion: rtzVersion.value as '1.0' | '1.2',
        densifyGcStepNm: step,
      },
      sourceFormat.value === '' ? undefined : (sourceFormat.value as FormatId),
    );
    currentOutput = { bytes: result.outputBytes, filename: result.filename, mimeType: result.mimeType };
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
