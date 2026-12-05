import { memo, useEffect, useRef, useState } from 'react';
import { Map as MLMap, NavigationControl, setWorkerUrl, type ExpressionSpecification } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { buildingRamp, camera } from '../../design/tokens';
import { useApp } from '../../store/app';
import { useRecords } from '../../api/hooks';

/**
 * Mapa base: OpenFreeMap (OpenStreetMap, sin clave). Los edificios se extruyen con la altura de OSM
 * (`render_height`). Es contexto geográfico: el backend no entrega datos por edificio.
 */
const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';

// MapLibre 6 (ESM) carga su worker por URL: Vite la resuelve como recurso.
setWorkerUrl(workerUrl);

let shakeEl: HTMLDivElement | null = null;
/** Desplaza el mapa unos píxeles (vibración). Se escribe directo al DOM: sin re-render de React. */
export function setMapShake(dx: number, dy: number) {
  if (shakeEl) shakeEl.style.transform = dx || dy ? `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0)` : '';
}

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function MapViewInner() {
  const container = useRef<HTMLDivElement>(null);
  const wrapper = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const [failed, setFailed] = useState(false);
  const booted = useApp((s) => s.booted);
  const { data: records } = useRecords();

  useEffect(() => {
    shakeEl = wrapper.current;
    if (!container.current) return;
    const reduce = reducedMotion();
    const start = reduce ? camera.piura : camera.peru;
    let map: MLMap;
    try {
      map = new MLMap({
        container: container.current,
        style: STYLE_URL,
        center: start.center,
        zoom: start.zoom,
        pitch: start.pitch,
        bearing: start.bearing,
        maxPitch: 70,
        attributionControl: { compact: true },
      });
    } catch {
      setFailed(true);
      return;
    }
    mapRef.current = map;
    map.addControl(new NavigationControl({ visualizePitch: true }), 'bottom-right');
    map.on('error', (e) => {
      if (!map.isStyleLoaded() && String(e.error?.message ?? '').match(/fetch|network|Failed/i)) setFailed(true);
    });
    map.on('load', () => {
      const layers = map.getStyle().layers ?? [];
      // Ocultar edificios 2D del estilo y añadir extrusión propia por altura.
      layers.filter((l) => l.id.includes('building')).forEach((l) => map.setLayoutProperty(l.id, 'visibility', 'none'));
      const labelLayer = layers.find((l) => l.type === 'symbol' && (l.layout as Record<string, unknown> | undefined)?.['text-field'])?.id;
      const height: ExpressionSpecification = ['coalesce', ['get', 'render_height'], 4];
      const ramp = buildingRamp.flatMap(([h, c]) => [h, c]);
      map.addLayer(
        {
          id: 'edificios-3d',
          type: 'fill-extrusion',
          source: 'openmaptiles',
          'source-layer': 'building',
          minzoom: 13,
          paint: {
            'fill-extrusion-color': ['interpolate', ['linear'], height, ...ramp] as unknown as ExpressionSpecification,
            'fill-extrusion-height': height,
            'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
            'fill-extrusion-opacity': 0.92,
            'fill-extrusion-vertical-gradient': true,
          },
        },
        labelLayer,
      );
    });
    return () => {
      map.remove();
      mapRef.current = null;
      shakeEl = null;
    };
  }, []);

  // Vuelo de cámara Perú → Piura al terminar la carga (omitido con prefers-reduced-motion).
  useEffect(() => {
    const map = mapRef.current;
    if (!booted || !map || reducedMotion()) return;
    const go = () => map.flyTo({ ...camera.piura, duration: 5200, curve: 1.6, essential: false });
    if (map.loaded()) go();
    else map.once('load', go);
  }, [booted]);

  // Estaciones: solo si el backend llega a entregar coordenadas (hoy /records no las incluye).
  useEffect(() => {
    const map = mapRef.current;
    const pts = (records ?? []).filter((r) => r.lat != null && r.lon != null);
    if (!map || pts.length === 0) return;
    const add = () => {
      const data = {
        type: 'FeatureCollection' as const,
        features: pts.map((r) => ({ type: 'Feature' as const, properties: { code: r.code }, geometry: { type: 'Point' as const, coordinates: [r.lon!, r.lat!] } })),
      };
      if (map.getSource('estaciones')) return;
      map.addSource('estaciones', { type: 'geojson', data });
      map.addLayer({ id: 'estaciones', type: 'circle', source: 'estaciones', paint: { 'circle-radius': 5, 'circle-color': '#0D9488', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
    };
    if (map.isStyleLoaded()) add();
    else map.once('load', add);
  }, [records]);

  return (
    <div ref={wrapper} className="absolute inset-0 will-change-transform" aria-hidden={false}>
      <div ref={container} className="absolute inset-0" role="region" aria-label="Mapa 3D de Piura con edificios extruidos por altura" />
      {failed && (
        <div className="absolute inset-0 flex items-center justify-center bg-[radial-gradient(ellipse_at_center,#FFFFFF_0%,#E8EEF3_70%)]">
          <p className="glass max-w-xs px-4 py-3 text-center text-[13px] text-muted">
            El mapa base no se pudo cargar (requiere internet para las teselas de OpenStreetMap). Los datos del backend siguen disponibles.
          </p>
        </div>
      )}
      {/* Velo inferior para legibilidad de los paneles */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-linear-to-b from-[#F3F6F9]/80 to-transparent" />
    </div>
  );
}

export const MapView = memo(MapViewInner);
