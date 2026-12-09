import React, { useEffect, useMemo, useState } from 'react';
import L from 'leaflet';
import { setWorkerUrl } from 'maplibre-gl';
import maplibreWorkerCode from 'maplibre-gl/dist/maplibre-gl-worker.mjs?raw';
import '@maplibre/maplibre-gl-leaflet';
import 'maplibre-gl/dist/maplibre-gl.css';

if (typeof window !== 'undefined' && typeof Blob !== 'undefined') {
  const cleanWorkerCode = maplibreWorkerCode.replace(
    /\/\/# sourceMappingURL=.*$/m,
    ''
  );
  const workerBlobUrl = URL.createObjectURL(
    new Blob([cleanWorkerCode], { type: 'text/javascript' })
  );
  setWorkerUrl(workerBlobUrl);
}
import {
  MapContainer,
  TileLayer,
  Polyline,
  Marker,
  Circle,
  useMap,
  useMapEvents,
} from 'react-leaflet';
import {
  Navigation,
  Plus,
  Minus,
  Layers,
  Globe2,
  ShieldAlert,
  CloudRain,
  Activity,
  Bus as BusIcon,
  X,
  Maximize2,
} from 'lucide-react';
import {
  useActiveFleetBuses,
  useBusStore,
  useFilteredBuses,
} from '../../store/useBusStore';
import { useHardwareStore } from '../../store/useHardwareStore';
import type {
  CityWeather,
  Geofence,
  MapLayerStyle,
  Route,
} from '../../types/bustrack';
import {
  SRI_LANKA_BOUNDS,
  calculateDistanceKm,
  getInitialIslandView,
  slicePolylineBetweenProgress,
} from '../../utils/geo';
import { ThreeBusLayer } from './ThreeBusLayer';
import {
  LEYLAND_BLUE_DARK_STYLE,
  LEYLAND_BLUE_LIGHT_STYLE,
} from '../../data/leylandVectorStyles';

const MAJOR_CITY_PINS: {
  name: string;
  lat: number;
  lng: number;
  isColombo?: boolean;
}[] = [
  { name: 'Trincomalee', lat: 8.5711, lng: 81.2335 },
  { name: 'Anuradhapura', lat: 8.3114, lng: 80.4037 },
  { name: 'Kurunegala', lat: 7.4863, lng: 80.3623 },
  { name: 'Kandy', lat: 7.2906, lng: 80.6337 },
  { name: 'Colombo', lat: 6.9344, lng: 79.8528, isColombo: true },
  { name: 'Galle', lat: 6.0328, lng: 80.2168 },
  { name: 'Matara', lat: 5.9485, lng: 80.5469 },
];

function createCityPinIcon(name: string, isColombo?: boolean): L.DivIcon {
  if (isColombo) {
    return L.divIcon({
      className: 'bustrack-custom-leaflet-icon',
      html: `
        <div style="position:relative; width:146px; height:90px; cursor:pointer;">
          <div style="position:absolute; left:52px; top:32px; width:48px; height:48px; border-radius:9999px; border:1.5px solid rgba(239,68,68,0.45); background:radial-gradient(circle, rgba(239,68,68,0.22) 0%, rgba(239,68,68,0) 72%);"></div>
          <div style="position:absolute; left:61px; top:41px; width:30px; height:30px; border-radius:9999px; border:1.6px solid rgba(239,68,68,0.78);"></div>
          <div style="position:absolute; left:70px; top:50px; width:12px; height:12px; border-radius:9999px; background:#ef4444; border:2.5px solid #ffffff; box-shadow:0 0 12px rgba(239,68,68,0.85);"></div>
          <div style="position:absolute; left:-4px; top:14px; padding:3px 11px; border-radius:9999px; background:rgba(30,41,59,0.88); border:1px solid rgba(255,255,255,0.35); color:#ffffff; font-family:'Plus Jakarta Sans',sans-serif; font-weight:800; font-size:12px; box-shadow:0 6px 16px rgba(15,23,42,0.35); white-space:nowrap;">
            Colombo
          </div>
        </div>
      `,
      iconSize: [146, 90],
      iconAnchor: [76, 56],
    });
  }

  return L.divIcon({
    className: 'bustrack-custom-leaflet-icon',
    html: `
      <div style="display:flex; align-items:center; gap:5px; cursor:pointer;">
        <div style="width:7px; height:7px; border-radius:9999px; background:#ef4444; border:1.5px solid #ffffff; box-shadow:0 0 6px rgba(239,68,68,0.75);"></div>
        <span style="padding:2px 9px; border-radius:9999px; background:rgba(30,41,59,0.84); border:1px solid rgba(255,255,255,0.25); color:#ffffff; font-family:'Plus Jakarta Sans',sans-serif; font-weight:700; font-size:10.5px; box-shadow:0 4px 12px rgba(15,23,42,0.28); white-space:nowrap;">
          ${name}
        </span>
      </div>
    `,
    iconSize: [120, 22],
    iconAnchor: [4, 11],
  });
}

function createGeofenceLabelIcon(geo: Geofence, busCount: number): L.DivIcon {
  const badgeBg =
    geo.type === 'hazard'
      ? 'rgba(225,29,72,0.92)'
      : geo.type === 'depot'
        ? 'rgba(5,150,105,0.92)'
        : 'rgba(37,99,235,0.9)';
  const subText =
    geo.type === 'hazard' && geo.speedAdvisoryKmh
      ? `Max ${geo.speedAdvisoryKmh} km/h · ${busCount} in zone`
      : `${busCount} ${busCount === 1 ? 'bus' : 'buses'} inside`;

  return L.divIcon({
    className: 'bustrack-custom-leaflet-icon',
    html: `
      <div style="padding:4px 10px; border-radius:12px; background:${badgeBg}; border:1px solid rgba(255,255,255,0.45); color:#fff; font-family:'Plus Jakarta Sans',sans-serif; box-shadow:0 8px 20px rgba(15,23,42,0.35); white-space:nowrap; pointer-events:none;">
        <div style="font-size:10px; font-weight:800; line-height:1.2;">${geo.name}</div>
        <div style="font-size:9px; font-weight:600; opacity:0.9;">${subText}</div>
      </div>
    `,
    iconSize: [190, 34],
    iconAnchor: [95, 17],
  });
}

function createWeatherBadgeIcon(w: CityWeather): L.DivIcon {
  const bg =
    w.condition === 'monsoon_storm' || w.condition === 'rain'
      ? 'rgba(30, 58, 138, 0.92)'
      : w.condition === 'hill_mist'
        ? 'rgba(71, 85, 105, 0.92)'
        : 'rgba(15, 23, 42, 0.88)';
  const emoji =
    w.condition === 'monsoon_storm'
      ? '⛈️'
      : w.condition === 'rain'
        ? '🌧️'
        : w.condition === 'hill_mist'
          ? '🌫️'
          : w.condition === 'clear'
            ? '☀️'
            : '⛅';

  return L.divIcon({
    className: 'bustrack-custom-leaflet-icon',
    html: `
      <div style="padding:4px 10px; border-radius:9999px; background:${bg}; border:1px solid rgba(147,197,253,0.45); color:#fff; font-family:'Plus Jakarta Sans',sans-serif; font-size:10.5px; font-weight:800; box-shadow:0 8px 22px rgba(15,23,42,0.4); white-space:nowrap; display:inline-flex; align-items:center; gap:5px; pointer-events:none;">
        <span>${emoji}</span>
        <span>${w.city} ${w.tempC}°C</span>
        ${w.rainMm > 0 ? `<span style="color:#93c5fd; font-weight:700;">· ${w.rainMm}mm</span>` : ''}
      </div>
    `,
    iconSize: [150, 26],
    iconAnchor: [75, -10],
  });
}

const MapController: React.FC<{
  center: [number, number];
  zoom: number;
  followBusId: string | null;
  mapFullscreen: boolean;
  onViewportChange: (zoom: number) => void;
  onStopFollow: () => void;
}> = ({
  center,
  zoom,
  followBusId,
  mapFullscreen,
  onViewportChange,
  onStopFollow,
}) => {
  const map = useMap();
  const prevCenterRef = React.useRef<[number, number]>(center);
  const prevZoomRef = React.useRef<number>(zoom);

  useEffect(() => {
    const [cLat, cLng] = center;
    const [pLat, pLng] = prevCenterRef.current;
    const dist = Math.hypot(cLat - pLat, cLng - pLng);

    if (dist > 0.0005 || zoom !== prevZoomRef.current) {
      prevCenterRef.current = center;
      prevZoomRef.current = zoom;
      map.flyTo(center, zoom, {
        animate: true,
        duration: 0.85,
      });
    }
  }, [center, zoom, map]);

  useMapEvents({
    zoomend: () => onViewportChange(map.getZoom()),
    dragstart: () => {
      if (followBusId) onStopFollow();
    },
  });

  useEffect(() => {
    onViewportChange(map.getZoom());
  }, [map, onViewportChange]);

  useEffect(() => {
    const id = setTimeout(() => map.invalidateSize(), 180);
    return () => clearTimeout(id);
  }, [map, mapFullscreen]);

  return null;
};

const VectorTileLayer: React.FC<{ mode: 'light' | 'dark' }> = ({ mode }) => {
  const map = useMap();

  useEffect(() => {
    const style =
      mode === 'dark' ? LEYLAND_BLUE_DARK_STYLE : LEYLAND_BLUE_LIGHT_STYLE;
    const glLayer = L.maplibreGL({ style });
    glLayer.addTo(map);

    return () => {
      if (map.hasLayer(glLayer)) {
        map.removeLayer(glLayer);
      }
    };
  }, [map, mode]);

  return null;
};

const MAP_TILES: Record<
  MapLayerStyle,
  {
    label: string;
    shortLabel: string;
    subtitle: string;
    swatch: string;
    url: string;
    attribution: string;
  }
> = {
  google_light: {
    label: 'Google Maps (Light)',
    shortLabel: 'Google Maps',
    subtitle: 'Daylight roads (Auto Dark)',
    swatch: 'from-sky-100 via-white to-emerald-100 border-slate-300',
    url: 'https://mt1.google.com/vt/lyrs=m&hl=en&x={x}&y={y}&z={z}',
    attribution: '&copy; Google Maps',
  },
  google_dark: {
    label: 'Google Maps (Dark)',
    shortLabel: 'Google Maps',
    subtitle: 'Night mode roads (Auto Light)',
    swatch: 'from-slate-950 via-[#0f1d38] to-slate-900 border-slate-600',
    url: 'https://mt1.google.com/vt/lyrs=m&hl=en&x={x}&y={y}&z={z}',
    attribution: '&copy; Google Maps',
  },
  leyland_blue: {
    label: 'Leyland Blue',
    shortLabel: 'Leyland Blue',
    subtitle: 'Ice-blue island & deep ocean',
    swatch: 'from-[#0d2240] via-[#4d97c7] to-[#dceefa] border-[#4d97c7]/60',
    url: '',
    attribution: '&copy; OpenFreeMap &copy; OpenStreetMap',
  },
  google_earth: {
    label: 'Google Earth',
    shortLabel: 'Google Earth',
    subtitle: '3D Hybrid aerial + highways',
    swatch: 'from-emerald-900 via-teal-800 to-sky-900 border-emerald-500/60',
    url: 'https://mt1.google.com/vt/lyrs=y&hl=en&x={x}&y={y}&z={z}',
    attribution: '&copy; Google Earth',
  },
  google_satellite: {
    label: 'Google Satellite',
    shortLabel: 'Satellite',
    subtitle: 'Pure high-res orbital imagery',
    swatch: 'from-slate-900 via-emerald-950 to-cyan-950 border-sky-500/60',
    url: 'https://mt1.google.com/vt/lyrs=s&hl=en&x={x}&y={y}&z={z}',
    attribution: '&copy; Google Satellite',
  },
};

export const LiveBusMap: React.FC<{ className?: string }> = ({
  className = 'w-full h-full',
}) => {
  const {
    theme,
    routes,
    geofences,
    weatherCities,
    mapLayer,
    mapOverlays,
    selectedBusId,
    followBusId,
    mapCenter,
    mapZoom,
    mapFullscreen,
    playbackActive,
    playbackTripId,
    playbackIndex,
    trips,
    selectBus,
    toggleSelectBus,
    toggleFollowBus,
    setMapView,
    setMapFullscreen,
    setMapLayer,
    toggleMapOverlay,
  } = useBusStore();

  const activeFleet = useActiveFleetBuses();
  const visibleBuses = useFilteredBuses();
  const systemMode = useHardwareStore((s) => s.systemMode);
  const [currentZoom, setCurrentZoom] = useState<number>(mapZoom);
  const [showLayerMenu, setShowLayerMenu] = useState<boolean>(false);

  const routesMap = useMemo(() => {
    const m: Record<string, Route> = {};
    for (const r of routes) m[r.id] = r;
    return m;
  }, [routes]);

  // Compute live route average moving speed for Speed/Congestion Corridor mode
  const routeCongestionColorMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const r of routes) {
      const onRoute = activeFleet.filter(
        (b) => b.routeId === r.id && b.status === 'moving'
      );
      if (onRoute.length === 0) {
        map[r.id] = '#10b981';
        continue;
      }
      const avgSpeed =
        onRoute.reduce((s, b) => s + b.speedKmh, 0) / onRoute.length;
      map[r.id] =
        avgSpeed >= 56 ? '#10b981' : avgSpeed >= 42 ? '#f59e0b' : '#ef4444';
    }
    return map;
  }, [routes, activeFleet]);

  // Live count of buses inside each geofence
  const geofenceBusCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    if (!mapOverlays.showGeofences) return counts;
    for (const g of geofences) {
      const radiusKm = g.radiusMeters / 1000;
      counts[g.id] = activeFleet.filter(
        (b) => calculateDistanceKm(g.lat, g.lng, b.lat, b.lng) <= radiusKm
      ).length;
    }
    return counts;
  }, [geofences, activeFleet, mapOverlays.showGeofences]);

  const selectedBusObj = useMemo(
    () => visibleBuses.find((b) => b.id === selectedBusId) || null,
    [visibleBuses, selectedBusId]
  );

  const selectedRoute = useMemo(
    () => (selectedBusObj ? routesMap[selectedBusObj.routeId] : null),
    [selectedBusObj, routesMap]
  );

  const playbackTrip = useMemo(() => {
    if (!playbackActive) return null;
    return trips.find((tr) => tr.id === playbackTripId) || trips[0] || null;
  }, [playbackActive, playbackTripId, trips]);

  const playbackRoute = useMemo(
    () => (playbackTrip ? routesMap[playbackTrip.routeId] : null),
    [playbackTrip, routesMap]
  );

  const tileMeta = MAP_TILES[mapLayer] || MAP_TILES.google_light;

  const displayedBuses = useMemo(() => {
    if (
      systemMode === 'real_hardware' ||
      currentZoom >= 9 ||
      mapOverlays.showAllFleetAtLowZoom
    ) {
      return visibleBuses;
    }
    const picked: typeof visibleBuses = [];
    if (selectedBusObj) {
      picked.push(selectedBusObj);
    }
    for (const b of visibleBuses) {
      if (b.id === selectedBusId) continue;
      picked.push(b);
      if (picked.length >= 10) break;
    }
    return picked;
  }, [
    systemMode,
    visibleBuses,
    currentZoom,
    selectedBusObj,
    selectedBusId,
    mapOverlays.showAllFleetAtLowZoom,
  ]);

  const activeOverlaysCount = [
    mapOverlays.showGeofences,
    mapOverlays.showSpeedCorridors,
    mapOverlays.showWeatherRadar,
    mapOverlays.showAllFleetAtLowZoom,
  ].filter(Boolean).length;

  return (
    <div
      className={`relative select-none ${
        mapLayer === 'google_dark'
          ? 'bustrack-dark-tiles'
          : mapLayer === 'leyland_blue'
            ? 'bustrack-leyland-tiles'
            : mapLayer === 'google_earth' || mapLayer === 'google_satellite'
              ? 'bustrack-vibrant-map'
              : ''
      } ${className}`}
    >

      <MapContainer
        center={mapCenter}
        zoom={mapZoom}
        minZoom={6.5}
        maxZoom={19}
        zoomSnap={0.25}
        zoomDelta={0.5}
        maxBounds={SRI_LANKA_BOUNDS}
        maxBoundsViscosity={0.85}
        zoomControl={false}
        className="w-full h-full z-0"
      >
        {mapLayer === 'leyland_blue' ? (
          <VectorTileLayer
            key={`vec-leyland-${theme}`}
            mode={theme}
          />
        ) : (
          <TileLayer
            key={mapLayer}
            url={tileMeta.url}
            attribution={tileMeta.attribution}
            maxZoom={19}
          />
        )}

        <MapController
          center={mapCenter}
          zoom={mapZoom}
          followBusId={followBusId}
          mapFullscreen={mapFullscreen}
          onViewportChange={setCurrentZoom}
          onStopFollow={() => {
            if (followBusId) toggleFollowBus(followBusId);
          }}
        />

        {/* Sri Lankan Highway Network Lines (Default Dark Blue OR Live Speed/Congestion Corridors) */}
        {!playbackActive &&
          routes.map((r) => {
            const isSel = selectedRoute?.id === r.id;
            const isLightStreet = mapLayer === 'google_light';
            const isLeyland = mapLayer === 'leyland_blue';
            const useLightStroke = isLightStreet || (isLeyland && theme === 'light');
            const baseStroke = mapOverlays.showSpeedCorridors
              ? routeCongestionColorMap[r.id] || '#10b981'
              : isSel
                ? useLightStroke
                  ? '#153b96'
                  : '#1d4ed8'
                : useLightStroke
                  ? '#1d4ed8'
                  : '#1e3a8a';

            return (
              <React.Fragment key={r.id}>
                <Polyline
                  positions={r.path}
                  pathOptions={{
                    color: baseStroke,
                    weight: useLightStroke
                      ? isSel
                        ? 6
                        : mapOverlays.showSpeedCorridors
                          ? 5
                          : 3.5
                      : isSel
                        ? 9
                        : 5.5,
                    opacity: useLightStroke
                      ? isSel
                        ? 0.35
                        : mapOverlays.showSpeedCorridors
                          ? 0.28
                          : 0.16
                      : isSel
                        ? 0.52
                        : 0.32,
                    lineCap: 'round',
                    lineJoin: 'round',
                  }}
                />
                <Polyline
                  positions={r.path}
                  pathOptions={{
                    color: baseStroke,
                    weight: useLightStroke
                      ? isSel
                        ? 2.8
                        : mapOverlays.showSpeedCorridors
                          ? 2.8
                          : 1.7
                      : isSel
                        ? 4.2
                        : 2.6,
                    opacity: useLightStroke
                      ? isSel
                        ? 0.92
                        : mapOverlays.showSpeedCorridors
                          ? 0.92
                          : 0.65
                      : isSel
                        ? 0.95
                        : 0.78,
                    lineCap: 'round',
                    lineJoin: 'round',
                  }}
                />
                {!useLightStroke && !mapOverlays.showSpeedCorridors && (
                  <Polyline
                    positions={r.path}
                    pathOptions={{
                      color: isSel ? '#fde047' : '#93c5fd',
                      weight: isSel ? 1.8 : 1.0,
                      opacity: isSel ? 0.95 : 0.68,
                      lineCap: 'round',
                      lineJoin: 'round',
                    }}
                  />
                )}
              </React.Fragment>
            );
          })}

        {/* Active Selected Bus Animated Directional Highway Highlight */}
        {!playbackActive && selectedRoute && selectedBusObj && (
          <Polyline
            positions={
              selectedBusObj.direction === 1
                ? slicePolylineBetweenProgress(
                    selectedRoute.path,
                    selectedBusObj.progressAlongRoute,
                    1
                  )
                : slicePolylineBetweenProgress(
                    selectedRoute.path,
                    0,
                    selectedBusObj.progressAlongRoute
                  ).reverse()
            }
            pathOptions={{
              color: '#fde047',
              weight: 3,
              opacity: 0.95,
              dashArray: '8, 14',
              className: 'bustrack-animated-polyline',
            }}
          />
        )}

        {/* Interactive Geofences & Hill-Country Hazard Zones Overlay */}
        {mapOverlays.showGeofences &&
          geofences.map((g) => {
            const stroke =
              g.type === 'hazard'
                ? '#e11d48'
                : g.type === 'depot'
                  ? '#10b981'
                  : '#3b82f6';
            return (
              <React.Fragment key={g.id}>
                <Circle
                  center={[g.lat, g.lng]}
                  radius={g.radiusMeters}
                  pathOptions={{
                    color: stroke,
                    fillColor: stroke,
                    fillOpacity: 0.16,
                    weight: 2,
                    dashArray: g.type === 'hazard' ? '6, 6' : undefined,
                  }}
                />
                <Marker
                  position={[g.lat, g.lng]}
                  icon={createGeofenceLabelIcon(g, geofenceBusCounts[g.id] || 0)}
                  interactive={false}
                />
              </React.Fragment>
            );
          })}

        {/* Sri Lanka Live Monsoon & Regional Weather Radar Overlay */}
        {mapOverlays.showWeatherRadar &&
          weatherCities.map((w) => {
            const isRainy =
              w.condition === 'rain' ||
              w.condition === 'monsoon_storm' ||
              w.condition === 'hill_mist';
            const color =
              w.condition === 'monsoon_storm'
                ? '#6366f1'
                : w.condition === 'rain'
                  ? '#3b82f6'
                  : w.condition === 'hill_mist'
                    ? '#94a3b8'
                    : '#f59e0b';
            return (
              <React.Fragment key={`wx-${w.city}`}>
                {isRainy && (
                  <Circle
                    center={[w.lat, w.lng]}
                    radius={18000 + w.rainMm * 1800}
                    pathOptions={{
                      color,
                      fillColor: color,
                      fillOpacity: 0.18,
                      weight: 1.5,
                      dashArray: '4, 6',
                    }}
                  />
                )}
                <Marker
                  position={[w.lat, w.lng]}
                  icon={createWeatherBadgeIcon(w)}
                  interactive={false}
                />
              </React.Fragment>
            );
          })}

        {/* Sri Lanka City Pills (Click to Fly to City Hub) */}
        {MAJOR_CITY_PINS.map((city) => (
          <Marker
            key={city.name}
            position={[city.lat, city.lng]}
            icon={createCityPinIcon(city.name, city.isColombo)}
            eventHandlers={{
              click: () => setMapView([city.lat, city.lng], 12),
            }}
          />
        ))}

        {/* Inline Playback Route Overlay */}
        {playbackActive &&
          playbackTrip &&
          playbackTrip.pathHistory.length > 0 && (
            <>
              {playbackRoute && (
                <Polyline
                  positions={slicePolylineBetweenProgress(
                    playbackRoute.path,
                    0,
                    playbackTrip.pathHistory[playbackIndex]?.progress ?? 0
                  )}
                  pathOptions={{
                    color:
                      mapLayer === 'google_light' ||
                      (mapLayer === 'leyland_blue' && theme === 'light')
                        ? '#0b1a4d'
                        : '#1d4ed8',
                    weight: 6,
                    opacity: 0.95,
                    lineCap: 'round',
                  }}
                />
              )}

              {playbackTrip.pathHistory.map((pt, idx) => {
                if (!pt.isStopPoint && !pt.isOverspeed) return null;
                return (
                  <Circle
                    key={idx}
                    center={[pt.lat, pt.lng]}
                    radius={750}
                    pathOptions={{
                      color: pt.isOverspeed ? '#f59e0b' : '#3b82f6',
                      fillColor: pt.isOverspeed ? '#f59e0b' : '#3b82f6',
                      fillOpacity: 0.65,
                    }}
                  />
                );
              })}
            </>
          )}

        {/* Uploaded 3D GLB Lanka Ashok Leyland Coach Engine */}
        <ThreeBusLayer
          buses={displayedBuses}
          routesMap={routesMap}
          selectedBusId={selectedBusId}
          followBusId={followBusId}
          playbackActive={playbackActive}
          playbackBusData={
            playbackActive &&
            playbackTrip &&
            playbackTrip.pathHistory[playbackIndex]
              ? {
                  id: `play-${playbackTrip.id}`,
                  numberPlate: playbackTrip.numberPlate,
                  speedKmh: playbackTrip.pathHistory[playbackIndex].speedKmh,
                  lat: playbackTrip.pathHistory[playbackIndex].lat,
                  lng: playbackTrip.pathHistory[playbackIndex].lng,
                  heading: playbackTrip.pathHistory[playbackIndex].heading,
                  progress: playbackTrip.pathHistory[playbackIndex].progress,
                  route: playbackRoute || undefined,
                }
              : null
          }
          onToggleSelectBus={(id) => toggleSelectBus(id, false)}
          onDeselectAll={() => selectBus(null)}
        />
      </MapContainer>

      {/* Speed Corridor Legend Pill (Shown only when Speed Corridors overlay is active and not in clean fullscreen) */}
      {!mapFullscreen && mapOverlays.showSpeedCorridors && (
        <div className="fixed left-3 lg:left-[84px] bottom-[84px] lg:bottom-[96px] z-[430] max-w-[calc(100vw-4.75rem)] px-3.5 py-2 rounded-2xl bg-white/90 dark:bg-[#0d1628]/90 backdrop-blur-xl border border-white/95 dark:border-white/15 shadow-lg flex flex-wrap items-center gap-2 sm:gap-3 text-[10.5px] font-display font-bold text-slate-700 dark:text-slate-200">
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
            Free Flow (&ge;56 km/h)
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
            Moderate (42–55)
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-red-500" />
            Slow / Hill (&lt;42)
          </span>
        </div>
      )}

      {/* Floating Glassmorphic Fullscreen, Navigation, Zoom, Street View Pegman & Google Layers Popover */}
      {!mapFullscreen && (
        <div
          className={`flex flex-col items-center gap-2 sm:gap-2.5 absolute bottom-[84px] lg:bottom-[98px] z-[435] transition-all duration-300 right-3 sm:right-5 ${
            selectedBusId ? 'lg:right-[382px]' : ''
          }`}
        >
          <button
            type="button"
            onClick={() => {
              setShowLayerMenu(false);
              setMapFullscreen(true);
              if (typeof document !== 'undefined') {
                void document.documentElement.requestFullscreen?.().catch(() => {});
              }
            }}
            title="Clean Map Fullscreen (Hide all panels & show only Sri Lanka map)"
            aria-label="Enter clean map fullscreen"
            className="w-10 h-10 rounded-full bg-white/88 dark:bg-[#0d1628]/85 backdrop-blur-xl border border-white/95 dark:border-white/15 shadow-[0_8px_24px_rgba(15,23,42,0.1)] flex items-center justify-center text-slate-700 dark:text-white hover:scale-105 transition-transform"
          >
            <Maximize2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              const v = getInitialIslandView();
              setMapView(v.center, v.zoom);
            }}
          title="Center on Sri Lanka Island"
          aria-label="Center on Sri Lanka Island"
          className="w-10 h-10 rounded-full bg-white/88 dark:bg-[#0d1628]/85 backdrop-blur-xl border border-white/95 dark:border-white/15 shadow-[0_8px_24px_rgba(15,23,42,0.1)] flex items-center justify-center hover:scale-105 transition-transform"
        >
          <Navigation className="w-4 h-4 text-red-500 fill-red-500 -rotate-12" />
        </button>

        <div className="flex flex-col rounded-2xl overflow-hidden bg-white/88 dark:bg-[#0d1628]/85 backdrop-blur-xl border border-white/95 dark:border-white/15 shadow-[0_8px_24px_rgba(15,23,42,0.1)]">
          <button
            type="button"
            onClick={() => setMapView(mapCenter, Math.min(19, currentZoom + 1))}
            aria-label="Zoom in"
            className="w-10 h-9 flex items-center justify-center text-slate-700 dark:text-white hover:bg-white/60 dark:hover:bg-white/10 border-b border-slate-200/70 dark:border-white/10"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setMapView(mapCenter, Math.max(6.5, currentZoom - 1))}
            aria-label="Zoom out"
            className="w-10 h-9 flex items-center justify-center text-slate-700 dark:text-white hover:bg-white/60 dark:hover:bg-white/10"
          >
            <Minus className="w-4 h-4" />
          </button>
        </div>

        {/* Map Layers & Live Overlays Button + Popover */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setShowLayerMenu((v) => !v)}
            title="Google Maps, Leyland Blue, Google Earth & Satellite Layers"
            aria-label="Open Map Layers and Overlays"
            className={`relative w-10 h-10 rounded-full backdrop-blur-xl border shadow-[0_8px_24px_rgba(15,23,42,0.1)] flex items-center justify-center hover:scale-105 transition-all ${
              showLayerMenu ||
              mapLayer === 'leyland_blue' ||
              mapLayer === 'google_earth' ||
              mapLayer === 'google_satellite'
                ? 'bg-red-600 text-white border-red-400/60 shadow-red-600/35'
                : 'bg-white/88 dark:bg-[#0d1628]/85 border-white/95 dark:border-white/15 text-slate-700 dark:text-white'
            }`}
          >
            <Layers className="w-4 h-4" />
            {activeOverlaysCount > 0 && (
              <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-emerald-500 text-white text-[9px] font-display font-black flex items-center justify-center ring-2 ring-white dark:ring-slate-900">
                {activeOverlaysCount}
              </span>
            )}
          </button>

          {showLayerMenu && (
            <div className="absolute right-12 bottom-0 w-72 sm:w-76 max-w-[calc(100vw-4.5rem)] rounded-3xl lal-glass-panel p-3.5 sm:p-4 space-y-3.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-display font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Globe2 className="w-4 h-4 text-red-500" />
                  Map &amp; Earth Layers
                </span>
                <button
                  type="button"
                  onClick={() => setShowLayerMenu(false)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* 4 Base Map Styles (Google Maps Light/Dark Auto, Leyland Blue, Google Earth, Satellite) */}
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    theme === 'dark' ? 'google_dark' : 'google_light',
                    'leyland_blue',
                    'google_earth',
                    'google_satellite',
                  ] as MapLayerStyle[]
                ).map((styleKey) => {
                  const active =
                    styleKey === 'google_light' || styleKey === 'google_dark'
                      ? mapLayer === 'google_light' || mapLayer === 'google_dark'
                      : mapLayer === styleKey;
                  const meta = MAP_TILES[styleKey];
                  return (
                    <button
                      key={styleKey}
                      type="button"
                      onClick={() => setMapLayer(styleKey)}
                      className={`p-2.5 rounded-2xl border text-left transition-all flex flex-col gap-1.5 ${
                        active
                          ? 'bg-red-600 text-white border-red-500 shadow-md shadow-red-600/25'
                          : 'bg-white/85 dark:bg-slate-800/80 text-slate-800 dark:text-slate-200 border-slate-200/80 dark:border-white/10 hover:border-red-300'
                      }`}
                    >
                      <div
                        className={`w-full h-6 rounded-lg bg-gradient-to-r border ${meta.swatch}`}
                      />
                      <div>
                        <div className="text-[11px] font-display font-extrabold leading-tight">
                          {meta.shortLabel}
                        </div>
                        <div
                          className={`text-[9.5px] leading-tight mt-0.5 ${
                            active
                              ? 'text-red-100'
                              : 'text-slate-400 dark:text-slate-400'
                          }`}
                        >
                          {meta.subtitle}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* 4 Live Telemetry Overlay Switches */}
              <div className="pt-2 border-t border-slate-200/80 dark:border-white/10 space-y-1.5">
                <div className="text-[10px] font-display font-extrabold uppercase tracking-wider text-slate-400">
                  Live Intelligence Overlays
                </div>

                {(
                  [
                    {
                      key: 'showGeofences',
                      label: 'Geofences & Hazard Zones',
                      icon: ShieldAlert,
                    },
                    {
                      key: 'showSpeedCorridors',
                      label: 'Highway Speed Corridors',
                      icon: Activity,
                    },
                    {
                      key: 'showWeatherRadar',
                      label: 'Sri Lanka Monsoon Radar',
                      icon: CloudRain,
                    },
                    {
                      key: 'showAllFleetAtLowZoom',
                      label: 'Show All 100 3D Coaches',
                      icon: BusIcon,
                    },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  const on = mapOverlays[item.key];
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => toggleMapOverlay(item.key)}
                      className={`w-full px-3 py-2 rounded-xl border flex items-center justify-between transition-all ${
                        on
                          ? 'bg-emerald-500/12 border-emerald-500/40 text-emerald-800 dark:text-emerald-300'
                          : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200/70 dark:border-white/10 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <span className="flex items-center gap-2 font-display font-bold text-[11px]">
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        {item.label}
                      </span>
                      <span
                        className={`w-7 h-4 rounded-full p-0.5 transition-colors flex items-center ${
                          on
                            ? 'bg-emerald-500 justify-end'
                            : 'bg-slate-300 dark:bg-slate-600 justify-start'
                        }`}
                      >
                        <span className="w-3 h-3 rounded-full bg-white shadow-sm" />
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
      )}
    </div>
  );
};
