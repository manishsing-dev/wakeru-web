'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  MapContainer,
  Marker,
  Polyline,
  Popup,
  TileLayer,
  useMap,
  useMapEvents,
} from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { useThemeStore } from '@/stores/theme.store';
import { AppIcon, type AppIconName } from '@/design-system/components/AppIcon';

export type LeafletMapStyle = 'voyager' | 'satellite' | 'dark' | 'positron';

export interface LeafletMarker {
  id: string;
  latitude: number;
  longitude: number;
  title?: string;
  name?: string;
  subtitle?: string;
  emoji?: string;
  type?: 'stop' | 'expense' | 'user' | 'custom' | 'venue';
  color?: string;
  amount?: number;
  category?: string;
  paidByName?: string;
  timestamp?: string;
  isHighlighted?: boolean;
  address?: string;
}

export interface LeafletPolyline {
  latitude: number;
  longitude: number;
}

export interface LeafletRegion {
  latitude: number;
  longitude: number;
  latitudeDelta?: number;
  longitudeDelta?: number;
}

export interface LeafletMapProps {
  markers?: LeafletMarker[];
  polylines?: LeafletPolyline[];
  initialRegion?: LeafletRegion;
  zoom?: number;
  interactive?: boolean;
  onMapPress?: (coordinate: { latitude: number; longitude: number }) => void;
  onMarkerPress?: (markerId: string) => void;
  mapStyle?: LeafletMapStyle;
  height?: number;
  autoFitOnUpdate?: boolean;
  showLayerToggle?: boolean;
  showRecenter?: boolean;
  className?: string;
}

const TILE_URLS: Record<
  LeafletMapStyle,
  {
    url: string;
    overlayUrl?: string;
    attribution: string;
    label: string;
    icon: AppIconName;
    maxNativeZoom?: number;
  }
> = {
  positron: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    overlayUrl:
      'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ',
    label: 'Clean',
    icon: 'map-pin',
    maxNativeZoom: 16,
  },
  voyager: {
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
    label: 'Street',
    icon: 'globe',
    maxNativeZoom: 19,
  },
  dark: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    overlayUrl:
      'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ',
    label: 'Dark',
    icon: 'moon',
    maxNativeZoom: 16,
  },
  satellite: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri',
    label: 'Satellite',
    icon: 'layers',
    maxNativeZoom: 18,
  },
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function createPinIcon(marker: LeafletMarker): L.DivIcon {
  const emoji = escapeHtml(marker.emoji || (marker.type === 'expense' ? '💳' : '📍'));
  const titleText = escapeHtml(marker.name || marker.title || '');
  const accent = marker.color || 'var(--token-semantic-colors-interaction-primary-default)';
  const isHighlighted = Boolean(marker.isHighlighted);

  const bg = isHighlighted
    ? accent
    : 'var(--token-semantic-colors-surface-fixed-dark)';
  const fg = isHighlighted
    ? 'var(--token-semantic-colors-interaction-on-primary)'
    : 'var(--token-semantic-colors-text-on-fixed-dark)';
  const scale = isHighlighted ? 'scale(1.06)' : 'scale(1)';

  return L.divIcon({
    className: 'wakeru-leaflet-pin',
    html: `<div style="position:relative;display:inline-flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%) ${scale};transition:transform 160ms ease;">
      <div style="display:inline-flex;align-items:center;gap:5px;padding:4px 9px;border-radius:9999px;background:${bg};color:${fg};border:2px solid ${accent};box-shadow:var(--token-semantic-shadows-raised);font-size:12px;font-weight:700;line-height:1.2;white-space:nowrap;">
        <span>${emoji}</span>${
          titleText
            ? `<span style="max-width:124px;overflow:hidden;text-overflow:ellipsis;">${titleText}</span>`
            : ''
        }
      </div>
      <span style="width:8px;height:8px;margin-top:-4px;transform:rotate(45deg);background:${bg};border-right:2px solid ${accent};border-bottom:2px solid ${accent};"></span>
    </div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

function MapViewportController({
  markers,
  autoFitOnUpdate,
  defaultZoom,
  fitTrigger,
  containerRef,
}: {
  markers: LeafletMarker[];
  autoFitOnUpdate: boolean;
  defaultZoom: number;
  fitTrigger: number;
  containerRef: React.RefObject<HTMLDivElement | null>;
}) {
  const map = useMap();
  const fittedRef = useRef(false);

  const fitToMarkers = useCallback(() => {
    if (markers.length > 1) {
      const bounds = L.latLngBounds(
        markers.map((m) => [m.latitude, m.longitude] as [number, number]),
      );
      if (bounds.isValid()) {
        map.fitBounds(bounds, { padding: [44, 44], maxZoom: 15, animate: true });
      }
    } else if (markers.length === 1) {
      map.setView([markers[0].latitude, markers[0].longitude], defaultZoom, {
        animate: true,
      });
    }
  }, [defaultZoom, map, markers]);

  useEffect(() => {
    if ((!fittedRef.current || autoFitOnUpdate) && markers.length > 0) {
      fitToMarkers();
      fittedRef.current = true;
    }
  }, [autoFitOnUpdate, fitToMarkers, markers.length]);

  useEffect(() => {
    if (fitTrigger > 0) {
      fitToMarkers();
    }
  }, [fitToMarkers, fitTrigger]);

  // Keep tiles crisp when sidebars collapse or tabs switch
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [containerRef, map]);

  return null;
}

function MapClickHandler({
  onMapPress,
}: {
  onMapPress?: (coord: { latitude: number; longitude: number }) => void;
}) {
  useMapEvents({
    click: (e) => {
      onMapPress?.({ latitude: e.latlng.lat, longitude: e.latlng.lng });
    },
  });
  return null;
}

export default function LeafletMapInner({
  markers = [],
  polylines = [],
  initialRegion,
  zoom = 13,
  interactive = true,
  onMapPress,
  onMarkerPress,
  mapStyle,
  height = 360,
  autoFitOnUpdate = true,
  showLayerToggle = true,
  showRecenter = true,
  className = '',
}: LeafletMapProps) {
  const isDark = useThemeStore((s) => s.isDark);
  const [manualStyle, setManualStyle] = useState<LeafletMapStyle | null>(null);
  const [fallbackForStyle, setFallbackForStyle] = useState<LeafletMapStyle | null>(null);
  const [fitTrigger, setFitTrigger] = useState(0);
  const [tileRetry, setTileRetry] = useState(0);
  const [unavailableAttempt, setUnavailableAttempt] = useState<string | null>(null);
  const tileHealthRef = useRef({ attempt: '', errors: 0, loaded: 0 });
  const wrapperRef = useRef<HTMLDivElement>(null);

  const effectiveStyle = manualStyle || mapStyle || (isDark ? 'dark' : 'positron');
  const tileFallback = fallbackForStyle === effectiveStyle;
  const tile = tileFallback ? TILE_URLS.voyager : TILE_URLS[effectiveStyle] || TILE_URLS.positron;
  const tileAttempt = `${effectiveStyle}-${tileFallback ? 'fallback' : 'primary'}-${tileRetry}`;
  const tileUnavailable = unavailableAttempt === tileAttempt;
  const currentTileHealth = () => {
    if (tileHealthRef.current.attempt !== tileAttempt) {
      tileHealthRef.current = { attempt: tileAttempt, errors: 0, loaded: 0 };
    }
    return tileHealthRef.current;
  };
  const handleTileFailure = (complete = false) => {
    const health = currentTileHealth();
    if (health.errors < 2 && !(complete && health.errors > 0 && health.loaded === 0)) return;
    if (!tileFallback && effectiveStyle !== 'voyager') {
      setFallbackForStyle(effectiveStyle);
    } else if (health.loaded === 0) {
      setUnavailableAttempt(tileAttempt);
    }
  };

  const validMarkers = useMemo(
    () =>
      markers.filter(
        (m) => Number.isFinite(m.latitude) && Number.isFinite(m.longitude),
      ),
    [markers],
  );

  const markerItems = useMemo(
    () =>
      validMarkers.map((marker) => ({
        marker,
        icon: createPinIcon(marker),
      })),
    [validMarkers],
  );

  const center = useMemo<[number, number]>(() => {
    if (
      initialRegion &&
      Number.isFinite(initialRegion.latitude) &&
      Number.isFinite(initialRegion.longitude)
    ) {
      return [initialRegion.latitude, initialRegion.longitude];
    }
    if (validMarkers.length > 0) {
      return [validMarkers[0].latitude, validMarkers[0].longitude];
    }
    return [15.2993, 74.124];
  }, [initialRegion, validMarkers]);

  const routePositions = useMemo<[number, number][]>(() => {
    if (polylines.length > 0) {
      return polylines
        .filter((p) => Number.isFinite(p.latitude) && Number.isFinite(p.longitude))
        .map((p) => [p.latitude, p.longitude]);
    }
    return validMarkers
      .filter((m) => m.type === 'stop')
      .map((m) => [m.latitude, m.longitude]);
  }, [validMarkers, polylines]);

  return (
    <div
      ref={wrapperRef}
      className={`relative isolate h-full w-full overflow-hidden border ${className}`}
      style={{
        height: className.includes('h-') ? undefined : `${height}px`,
        borderRadius: 'var(--token-semantic-radii-card)',
        borderColor: 'var(--token-semantic-colors-border-default)',
        backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
      }}
    >
      <MapContainer
        center={center}
        zoom={zoom}
        scrollWheelZoom={interactive}
        dragging={interactive}
        zoomControl={interactive}
        className="h-full w-full"
        style={{ zIndex: 1 }}
      >
        <TileLayer
          key={tileAttempt}
          url={tile.url}
          attribution={tile.attribution}
          maxNativeZoom={tile.maxNativeZoom ?? 18}
          maxZoom={19}
          eventHandlers={{
            loading: () => {
              // Track each visible tile batch, including after panning and zooming.
              tileHealthRef.current = { attempt: tileAttempt, errors: 0, loaded: 0 };
            },
            tileload: () => {
              currentTileHealth().loaded += 1;
              setUnavailableAttempt((previous) => previous === tileAttempt ? null : previous);
            },
            tileerror: () => {
              currentTileHealth().errors += 1;
              handleTileFailure();
            },
            load: () => handleTileFailure(true),
          }}
        />
        {!tileFallback && tile.overlayUrl ? (
          <TileLayer
            key={`${effectiveStyle}-overlay`}
            url={tile.overlayUrl}
            maxNativeZoom={tile.maxNativeZoom ?? 16}
            maxZoom={19}
            pane="overlayPane"
          />
        ) : null}

        <MapViewportController
          markers={validMarkers}
          autoFitOnUpdate={autoFitOnUpdate}
          defaultZoom={zoom}
          fitTrigger={fitTrigger}
          containerRef={wrapperRef}
        />

        {onMapPress && !tileUnavailable ? <MapClickHandler onMapPress={onMapPress} /> : null}

        {routePositions.length > 1 ? (
          <Polyline
            positions={routePositions}
            pathOptions={{
              color: 'var(--token-semantic-colors-interaction-primary-default)',
              dashArray: '6 8',
              weight: 3,
              opacity: 0.85,
            }}
          />
        ) : null}

        {markerItems.map(({ marker, icon }) => {
          const heading = marker.name || marker.title;
          const secondary = marker.subtitle || marker.address;
          const hasPopup = Boolean(heading || secondary || marker.paidByName || marker.category);

          return (
            <Marker
              key={marker.id}
              position={[marker.latitude, marker.longitude]}
              icon={icon}
              zIndexOffset={marker.isHighlighted ? 500 : 0}
              eventHandlers={{
                click: () => onMarkerPress?.(marker.id),
              }}
            >
              {hasPopup ? (
                <Popup>
                  <div className="min-w-36 space-y-1 text-xs">
                    {heading ? (
                      <p className="font-bold">
                        {marker.emoji ? `${marker.emoji} ` : ''}
                        {heading}
                      </p>
                    ) : null}
                    {secondary ? <p className="opacity-80">{secondary}</p> : null}
                    {marker.category || marker.paidByName ? (
                      <p className="text-[11px] opacity-70">
                        {[marker.category, marker.paidByName ? `Paid by ${marker.paidByName}` : null]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    ) : null}
                  </div>
                </Popup>
              ) : null}
            </Marker>
          );
        })}
      </MapContainer>

      {tileUnavailable ? (
        <div role="status" aria-live="polite" className="absolute bottom-4 left-3 right-3 rounded-lg border p-3 text-xs shadow-sm"
          style={{ zIndex: 440, backgroundColor: 'var(--token-semantic-colors-surface-raised)', color: 'var(--token-semantic-colors-text-primary)', borderColor: 'var(--token-semantic-colors-border-default)' }}>
          <p className="font-semibold">Map unavailable</p>
          <p>Map tiles could not load. Existing pins are preserved.{onMapPress ? ' Continue with manual destination details without a map pin.' : ''}</p>
          <button type="button" className="mt-2 font-semibold underline" onClick={() => {
            setFallbackForStyle(null);
            setUnavailableAttempt(null);
            setTileRetry(value => value + 1);
          }}>Retry map</button>
        </div>
      ) : tileFallback ? (
        <p role="status" className="pointer-events-none absolute bottom-4 left-3 rounded-lg border px-2 py-1 text-xs"
          style={{ zIndex: 440, backgroundColor: 'var(--token-semantic-colors-surface-raised)', color: 'var(--token-semantic-colors-text-primary)', borderColor: 'var(--token-semantic-colors-border-default)' }}>
          Using alternate street map tiles.
        </p>
      ) : null}

      {/* Top-Right Controls: Layer Switcher + Fit-All Recenter */}
      {showLayerToggle || (showRecenter && validMarkers.length > 0) ? (
        <div
          className="absolute top-3 right-3 flex items-center gap-1.5"
          style={{ zIndex: 450 }}
        >
          {showRecenter && validMarkers.length > 0 ? (
            <button
              type="button"
              onClick={() => setFitTrigger((c) => c + 1)}
              aria-label="Recenter map to markers"
              title="Recenter map"
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border transition-colors hover:bg-surface-muted"
              style={{
                backgroundColor: 'var(--token-semantic-colors-surface-raised)',
                borderColor: 'var(--token-semantic-colors-border-default)',
                color: 'var(--token-semantic-colors-text-primary)',
                boxShadow: 'var(--token-semantic-shadows-raised)',
              }}
            >
              <AppIcon name="compass" size={14} />
            </button>
          ) : null}

          {showLayerToggle ? (
            <div
              role="group"
              aria-label="Map style"
              className="flex items-center gap-0.5 rounded-full border p-0.5"
              style={{
                backgroundColor: 'var(--token-semantic-colors-surface-raised)',
                borderColor: 'var(--token-semantic-colors-border-default)',
                boxShadow: 'var(--token-semantic-shadows-raised)',
              }}
            >
              {(['positron', 'voyager', 'dark', 'satellite'] as const).map((styleKey) => {
                const selected = effectiveStyle === styleKey;
                const meta = TILE_URLS[styleKey];
                return (
                  <button
                    key={styleKey}
                    type="button"
                    onClick={() => {
                      setFallbackForStyle(null);
                      setUnavailableAttempt(null);
                      setTileRetry(value => value + 1);
                      setManualStyle(styleKey);
                    }}
                    aria-pressed={selected}
                    aria-label={`${meta.label} map`}
                    title={`${meta.label} map`}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold transition-colors"
                    style={{
                      backgroundColor: selected
                        ? 'var(--token-semantic-colors-interaction-primary-default)'
                        : 'transparent',
                      color: selected
                        ? 'var(--token-semantic-colors-interaction-on-primary)'
                        : 'var(--token-semantic-colors-text-secondary)',
                    }}
                  >
                    <AppIcon name={meta.icon} size={13} />
                    <span className="hidden sm:inline">{meta.label}</span>
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}// 'use client';

// import React, { useEffect, useMemo, useRef, useState } from 'react';
// import L from 'leaflet';
// import {
//   MapContainer,
//   Marker,
//   Polyline,
//   Popup,
//   TileLayer,
//   useMap,
//   useMapEvents,
// } from 'react-leaflet';
// import 'leaflet/dist/leaflet.css';
// import { useThemeStore } from '@/stores/theme.store';
// import { AppIcon } from '@/design-system/components/AppIcon';

// export type LeafletMapStyle = 'voyager' | 'satellite' | 'dark' | 'positron';

// export interface LeafletMarker {
//   id: string;
//   latitude: number;
//   longitude: number;
//   title?: string;
//   name?: string;
//   subtitle?: string;
//   emoji?: string;
//   type?: 'stop' | 'expense' | 'user' | 'custom' | 'venue';
//   color?: string;
//   amount?: number;
//   category?: string;
//   paidByName?: string;
//   timestamp?: string;
//   isHighlighted?: boolean;
//   address?: string;
// }

// export interface LeafletPolyline {
//   latitude: number;
//   longitude: number;
// }

// export interface LeafletRegion {
//   latitude: number;
//   longitude: number;
//   latitudeDelta?: number;
//   longitudeDelta?: number;
// }

// export interface LeafletMapProps {
//   markers?: LeafletMarker[];
//   polylines?: LeafletPolyline[];
//   initialRegion?: LeafletRegion;
//   zoom?: number;
//   interactive?: boolean;
//   onMapPress?: (coordinate: { latitude: number; longitude: number }) => void;
//   onMarkerPress?: (markerId: string) => void;
//   mapStyle?: LeafletMapStyle;
//   height?: number;
//   autoFitOnUpdate?: boolean;
//   showLayerToggle?: boolean;
//   className?: string;
// }

// const TILE_URLS: Record<LeafletMapStyle, { url: string; attribution: string; label: string }> = {
//   voyager: {
//     url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
//     attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
//     label: 'Light',
//   },
//   positron: {
//     url: 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png',
//     attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
//     label: 'Light',
//   },
//   dark: {
//     url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
//     attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
//     label: 'Dark',
//   },
//   satellite: {
//     url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
//     attribution: 'Tiles &copy; Esri',
//     label: 'Satellite',
//   },
// };

// function createPinIcon(marker: LeafletMarker): L.DivIcon {
//   const emoji = marker.emoji || (marker.type === 'expense' ? '💳' : '📍');
//   const titleText = marker.name || marker.title || '';
//   const escapedTitle = titleText
//     .replace(/&/g, '&amp;')
//     .replace(/</g, '&lt;')
//     .replace(/>/g, '&gt;');
//   const borderColor = marker.color || 'var(--token-semantic-colors-interaction-primary-default)';

//   return L.divIcon({
//     className: 'wakeru-leaflet-pin',
//     html: `<div style="display:inline-flex;align-items:center;gap:4px;padding:4px 8px;border-radius:9999px;background:var(--token-semantic-colors-surface-fixed-dark);color:var(--token-semantic-colors-text-on-fixed-dark);border:2px solid ${borderColor};box-shadow:var(--token-semantic-shadows-raised);font-size:12px;font-weight:700;white-space:nowrap;">
//       <span>${emoji}</span>${escapedTitle ? `<span style="max-width:110px;overflow:hidden;text-overflow:ellipsis;">${escapedTitle}</span>` : ''}
//     </div>`,
//     iconSize: [0, 0],
//     iconAnchor: [16, 16],
//   });
// }

// function MapBoundsController({
//   markers,
//   autoFitOnUpdate,
// }: {
//   markers: LeafletMarker[];
//   autoFitOnUpdate: boolean;
// }) {
//   const map = useMap();
//   const fittedRef = useRef(false);

//   useEffect(() => {
//     if ((!fittedRef.current || autoFitOnUpdate) && markers.length > 1) {
//       const bounds = L.latLngBounds(
//         markers.map((m) => [m.latitude, m.longitude] as [number, number]),
//       );
//       if (bounds.isValid()) {
//         map.fitBounds(bounds, { padding: [36, 36], maxZoom: 15 });
//         fittedRef.current = true;
//       }
//     }
//   }, [autoFitOnUpdate, map, markers]);

//   return null;
// }

// function MapClickHandler({
//   onMapPress,
// }: {
//   onMapPress?: (coord: { latitude: number; longitude: number }) => void;
// }) {
//   useMapEvents({
//     click: (e) => {
//       onMapPress?.({ latitude: e.latlng.lat, longitude: e.latlng.lng });
//     },
//   });
//   return null;
// }

// export default function LeafletMapInner({
//   markers = [],
//   polylines = [],
//   initialRegion,
//   zoom = 13,
//   interactive = true,
//   onMapPress,
//   onMarkerPress,
//   mapStyle,
//   height = 360,
//   autoFitOnUpdate = true,
//   showLayerToggle = true,
//   className = '',
// }: LeafletMapProps) {
//   const isDark = useThemeStore((s) => s.isDark);
//   const [manualStyle, setManualStyle] = useState<LeafletMapStyle | null>(null);

//   const effectiveStyle = manualStyle || mapStyle || (isDark ? 'dark' : 'voyager');
//   const tile = TILE_URLS[effectiveStyle] || TILE_URLS.voyager;

//   const center = useMemo<[number, number]>(() => {
//     if (initialRegion) {
//       return [initialRegion.latitude, initialRegion.longitude];
//     }
//     if (markers.length > 0) {
//       return [markers[0].latitude, markers[0].longitude];
//     }
//     return [15.2993, 74.124];
//   }, [initialRegion, markers]);

//   const routePositions = useMemo<[number, number][]>(() => {
//     if (polylines.length > 0) {
//       return polylines.map((p) => [p.latitude, p.longitude]);
//     }
//     return markers
//       .filter((m) => m.type === 'stop')
//       .map((m) => [m.latitude, m.longitude]);
//   }, [markers, polylines]);

//   return (
//     <div
//       className={`relative w-full overflow-hidden border ${className}`}
//       style={{
//         height: `${height}px`,
//         borderRadius: 'var(--token-semantic-radii-card)',
//         borderColor: 'var(--token-semantic-colors-border-default)',
//         backgroundColor: 'var(--token-semantic-colors-surface-sunken)',
//       }}
//     >
//       <MapContainer
//         center={center}
//         zoom={zoom}
//         scrollWheelZoom={interactive}
//         dragging={interactive}
//         zoomControl={interactive}
//         className="h-full w-full"
//         style={{ zIndex: 1 }}
//       >
//         <TileLayer url={tile.url} attribution={tile.attribution} />
//         <MapBoundsController markers={markers} autoFitOnUpdate={autoFitOnUpdate} />
//         {onMapPress ? <MapClickHandler onMapPress={onMapPress} /> : null}

//         {routePositions.length > 1 ? (
//           <Polyline
//             positions={routePositions}
//             pathOptions={{ dashArray: '6 8', weight: 3, opacity: 0.85 }}
//           />
//         ) : null}

//         {markers.map((marker) => (
//           <Marker
//             key={marker.id}
//             position={[marker.latitude, marker.longitude]}
//             icon={createPinIcon(marker)}
//             eventHandlers={{
//               click: () => onMarkerPress?.(marker.id),
//             }}
//           >
//             {marker.name || marker.title || marker.subtitle ? (
//               <Popup>
//                 <div className="space-y-1 text-xs">
//                   <p className="font-bold">
//                     {marker.emoji ? `${marker.emoji} ` : ''}
//                     {marker.name || marker.title}
//                   </p>
//                   {marker.subtitle || marker.address ? (
//                     <p>{marker.subtitle || marker.address}</p>
//                   ) : null}
//                 </div>
//               </Popup>
//             ) : null}
//           </Marker>
//         ))}
//       </MapContainer>

//       {showLayerToggle ? (
//         <div
//           role="group"
//           aria-label="Map style"
//           className="absolute top-3 right-3 flex items-center gap-1 rounded-full p-1"
//           style={{
//             zIndex: 'var(--token-semantic-z-index-raised)',
//             backgroundColor: 'var(--token-semantic-colors-surface-fixed-dark)',
//             color: 'var(--token-semantic-colors-text-on-fixed-dark)',
//             boxShadow: 'var(--token-semantic-shadows-raised)',
//           }}
//         >
//           {(['positron', 'voyager', 'dark', 'satellite'] as const).map((styleKey) => {
//             const selected = effectiveStyle === styleKey;
//             const iconName =
//               styleKey === 'dark'
//                 ? 'moon'
//                 : styleKey === 'satellite'
//                   ? 'layers'
//                   : styleKey === 'positron'
//                     ? 'map-pin'
//                     : 'globe';
//             return (
//               <button
//                 key={styleKey}
//                 type="button"
//                 onClick={() => setManualStyle(styleKey)}
//                 aria-pressed={selected}
//                 aria-label={`${TILE_URLS[styleKey].label} map`}
//                 title={`${TILE_URLS[styleKey].label} map`}
//                 className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold transition-colors"
//                 style={{
//                   backgroundColor: selected
//                     ? 'var(--token-semantic-colors-interaction-primary-default)'
//                     : 'transparent',
//                   color: selected
//                     ? 'var(--token-semantic-colors-interaction-on-primary)'
//                     : 'var(--token-semantic-colors-text-on-fixed-dark)',
//                 }}
//               >
//                 <span
//                   className="inline-flex h-5 w-5 items-center justify-center rounded-full"
//                   style={{
//                     backgroundColor: selected
//                       ? 'color-mix(in srgb, var(--token-semantic-colors-interaction-on-primary) 18%, transparent)'
//                       : 'transparent',
//                   }}
//                 >
//                   <AppIcon name={iconName} size={13} />
//                 </span>
//                 {TILE_URLS[styleKey].label}
//               </button>
//             );
//           })}
//         </div>
//       ) : null}
//     </div>
//   );
// }
