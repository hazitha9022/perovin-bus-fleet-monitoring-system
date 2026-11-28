import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Compass,
  Copy,
  Check,
  ExternalLink,
  Eye,
  Globe2,
  KeyRound,
  Map as MapIcon,
  Maximize2,
  Minimize2,
  Navigation,
  Radio,
  Sparkles,
  X,
} from 'lucide-react';
import { useActiveFleetBuses, useBusStore } from '../../store/useBusStore';

declare global {
  interface Window {
    google?: {
      maps?: {
        StreetViewPanorama: new (
          container: HTMLElement,
          opts?: Record<string, unknown>
        ) => {
          setPosition: (pos: { lat: number; lng: number }) => void;
          setPov: (pov: { heading: number; pitch: number }) => void;
        };
        StreetViewService: new () => {
          getPanorama: (
            req: {
              location: { lat: number; lng: number };
              radius: number;
              source?: string;
            },
            cb: (
              data: {
                location?: {
                  latLng?: { lat: () => number; lng: () => number };
                  description?: string;
                };
              } | null,
              status: string
            ) => void
          ) => void;
        };
      };
    };
  }
}

let googleMapsScriptPromise: Promise<boolean> | null = null;
let loadedApiKey = '';

function loadGoogleMapsSdk(apiKey: string): Promise<boolean> {
  if (typeof window === 'undefined' || !apiKey.trim()) {
    return Promise.resolve(false);
  }
  if (window.google?.maps?.StreetViewPanorama && loadedApiKey === apiKey) {
    return Promise.resolve(true);
  }
  if (googleMapsScriptPromise && loadedApiKey === apiKey) {
    return googleMapsScriptPromise;
  }

  loadedApiKey = apiKey;
  googleMapsScriptPromise = new Promise((resolve) => {
    const existing = document.getElementById('lal-google-maps-js-sdk');
    if (existing) existing.remove();

    const script = document.createElement('script');
    script.id = 'lal-google-maps-js-sdk';
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(
      apiKey.trim()
    )}`;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve(Boolean(window.google?.maps));
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });
  return googleMapsScriptPromise;
}

function compassLabel(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round(((deg % 360) + 360) % 360 / 45) % 8];
}

export const GoogleEarthStreetViewModal: React.FC = () => {
  const {
    streetViewTarget,
    googleMapsApiKey,
    closeStreetView,
    setGoogleMapsApiKey,
  } = useBusStore();
  const activeBuses = useActiveFleetBuses();

  const [activeTab, setActiveTab] = useState<
    'street_view' | 'google_earth' | 'google_maps'
  >('street_view');
  const [autoSyncBus, setAutoSyncBus] = useState<boolean>(true);
  const [expanded, setExpanded] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);
  const [showKeyConfig, setShowKeyConfig] = useState<boolean>(false);
  const [keyDraft, setKeyDraft] = useState<string>(googleMapsApiKey);
  const [panoStatus, setPanoStatus] = useState<
    'idle' | 'loading' | 'ready' | 'no_coverage' | 'sdk_error'
  >('idle');
  const [panoRoadName, setPanoRoadName] = useState<string>('');

  const panoContainerRef = useRef<HTMLDivElement | null>(null);
  const panoInstanceRef = useRef<{
    setPosition: (pos: { lat: number; lng: number }) => void;
    setPov: (pov: { heading: number; pitch: number }) => void;
  } | null>(null);

  useEffect(() => {
    setKeyDraft(googleMapsApiKey);
  }, [googleMapsApiKey]);

  const liveBus = useMemo(() => {
    if (!streetViewTarget?.busId) return null;
    return activeBuses.find((b) => b.id === streetViewTarget.busId) || null;
  }, [activeBuses, streetViewTarget?.busId]);

  const lat = autoSyncBus && liveBus ? liveBus.lat : streetViewTarget?.lat ?? 6.9344;
  const lng = autoSyncBus && liveBus ? liveBus.lng : streetViewTarget?.lng ?? 79.8528;
  const heading =
    autoSyncBus && liveBus ? liveBus.heading : streetViewTarget?.heading ?? 0;
  const speedKmh =
    autoSyncBus && liveBus ? liveBus.speedKmh : streetViewTarget?.speedKmh ?? 0;

  // Throttle iframe coordinate updates slightly so live sync doesn't flicker iframes every 60fps tick
  const [iframeCoord, setIframeCoord] = useState<{ lat: number; lng: number }>({
    lat,
    lng,
  });

  useEffect(() => {
    if (!streetViewTarget) return;
    setIframeCoord({ lat: streetViewTarget.lat, lng: streetViewTarget.lng });
  }, [streetViewTarget]);

  useEffect(() => {
    if (!streetViewTarget || !autoSyncBus || !liveBus) return;
    const dist = Math.hypot(
      liveBus.lat - iframeCoord.lat,
      liveBus.lng - iframeCoord.lng
    );
    if (dist > 0.0022) {
      setIframeCoord({ lat: liveBus.lat, lng: liveBus.lng });
    }
  }, [streetViewTarget, autoSyncBus, liveBus, iframeCoord]);

  // Mount / update official Google StreetViewPanorama when API key is configured
  useEffect(() => {
    if (
      !streetViewTarget ||
      activeTab !== 'street_view' ||
      !googleMapsApiKey.trim()
    ) {
      panoInstanceRef.current = null;
      return;
    }

    let cancelled = false;
    setPanoStatus('loading');

    void loadGoogleMapsSdk(googleMapsApiKey).then((ok) => {
      if (cancelled) return;
      if (
        !ok ||
        !window.google?.maps?.StreetViewPanorama ||
        !window.google?.maps?.StreetViewService ||
        !panoContainerRef.current
      ) {
        setPanoStatus('sdk_error');
        return;
      }

      const svService = new window.google.maps.StreetViewService();
      svService.getPanorama(
        {
          location: { lat, lng },
          radius: 450,
          source: 'outdoor',
        },
        (data, status) => {
          if (cancelled || !panoContainerRef.current) return;
          if (status === 'OK' && data?.location?.latLng) {
            const pLat = data.location.latLng.lat();
            const pLng = data.location.latLng.lng();
            setPanoRoadName(data.location.description || '');

            if (!panoInstanceRef.current && window.google?.maps?.StreetViewPanorama) {
              panoInstanceRef.current =
                new window.google.maps.StreetViewPanorama(
                  panoContainerRef.current,
                  {
                    position: { lat: pLat, lng: pLng },
                    pov: { heading, pitch: 3 },
                    zoom: 1,
                    addressControl: true,
                    linksControl: true,
                    panControl: true,
                    enableCloseButton: false,
                    fullscreenControl: true,
                    motionTracking: false,
                  }
                );
            } else if (panoInstanceRef.current) {
              panoInstanceRef.current.setPosition({ lat: pLat, lng: pLng });
              panoInstanceRef.current.setPov({ heading, pitch: 3 });
            }
            setPanoStatus('ready');
          } else {
            setPanoStatus('no_coverage');
          }
        }
      );
    });

    return () => {
      cancelled = true;
    };
  }, [streetViewTarget, activeTab, googleMapsApiKey, iframeCoord.lat, iframeCoord.lng, heading, lat, lng]);

  if (!streetViewTarget) return null;

  const streetViewExternalUrl = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat.toFixed(
    6
  )},${lng.toFixed(6)}&heading=${Math.round(heading)}&pitch=3&fov=85`;

  const googleEarth3dUrl = `https://earth.google.com/web/@${lat.toFixed(
    6
  )},${lng.toFixed(6)},45a,520d,35y,${Math.round(heading)}h,62t,0r`;

  const googleMapsRouteUrl =
    streetViewTarget.startLat !== undefined &&
    streetViewTarget.endLat !== undefined
      ? `https://www.google.com/maps/dir/?api=1&origin=${streetViewTarget.startLat},${streetViewTarget.startLng}&destination=${streetViewTarget.endLat},${streetViewTarget.endLng}&waypoints=${lat.toFixed(
          6
        )},${lng.toFixed(6)}&travelmode=driving`
      : `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(
          6
        )},${lng.toFixed(6)}`;

  const embedEarthUrl = `https://maps.google.com/maps?q=${iframeCoord.lat.toFixed(
    6
  )},${iframeCoord.lng.toFixed(6)}&hl=en&z=18&t=k&output=embed`;

  const embedHybridStreetUrl = `https://maps.google.com/maps?q=${iframeCoord.lat.toFixed(
    6
  )},${iframeCoord.lng.toFixed(6)}&hl=en&z=19&t=h&output=embed`;

  const embedRoadMapsUrl = `https://maps.google.com/maps?q=${iframeCoord.lat.toFixed(
    6
  )},${iframeCoord.lng.toFixed(6)}&hl=en&z=15&t=m&output=embed`;

  const handleCopyCoords = () => {
    navigator.clipboard
      ?.writeText(`${lat.toFixed(6)}, ${lng.toFixed(6)}`)
      .catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[590] flex items-center justify-center p-3 sm:p-5 bg-slate-950/70 backdrop-blur-md select-none">
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 12 }}
          transition={{ duration: 0.2 }}
          className={`rounded-[30px] bg-white/95 dark:bg-[#081020]/95 backdrop-blur-2xl border border-white/90 dark:border-white/15 shadow-[0_28px_80px_rgba(0,0,0,0.65)] flex flex-col overflow-hidden transition-all ${
            expanded
              ? 'w-[98vw] h-[94vh]'
              : 'w-full max-w-5xl h-[82vh] max-h-[760px]'
          }`}
        >
          {/* Top Studio Header */}
          <div className="px-5 py-3.5 border-b border-slate-200/80 dark:border-white/10 flex flex-wrap items-center justify-between gap-3 bg-white/60 dark:bg-slate-900/60">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-red-500 to-amber-500 text-white flex items-center justify-center shadow-md shrink-0">
                <Globe2 className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm sm:text-base font-display font-extrabold text-slate-900 dark:text-white truncate">
                    {liveBus
                      ? `${liveBus.numberPlate} — Google Earth & Street View`
                      : streetViewTarget.title}
                  </h2>
                  {liveBus && (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-mono font-bold shrink-0">
                      {speedKmh} km/h · {Math.round(heading)}°{' '}
                      {compassLabel(heading)}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {liveBus?.currentTown || streetViewTarget.subtitle}
                  {panoRoadName ? ` · Pano: ${panoRoadName}` : ''}
                </p>
              </div>
            </div>

            {/* Mode Switcher Pills */}
            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800/90 p-1 rounded-2xl border border-slate-200/80 dark:border-white/10">
              <button
                type="button"
                onClick={() => setActiveTab('street_view')}
                className={`px-3 py-1.5 rounded-xl text-xs font-display font-bold flex items-center gap-1.5 transition-all ${
                  activeTab === 'street_view'
                    ? 'bg-gradient-to-r from-red-600 to-red-500 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Street View 360°</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('google_earth')}
                className={`px-3 py-1.5 rounded-xl text-xs font-display font-bold flex items-center gap-1.5 transition-all ${
                  activeTab === 'google_earth'
                    ? 'bg-gradient-to-r from-red-600 to-red-500 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Globe2 className="w-3.5 h-3.5" />
                <span>Google Earth 3D</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('google_maps')}
                className={`px-3 py-1.5 rounded-xl text-xs font-display font-bold flex items-center gap-1.5 transition-all ${
                  activeTab === 'google_maps'
                    ? 'bg-gradient-to-r from-red-600 to-red-500 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <MapIcon className="w-3.5 h-3.5" />
                <span>Google Maps</span>
              </button>
            </div>

            {/* Right Controls */}
            <div className="flex items-center gap-1.5">
              {liveBus && (
                <button
                  type="button"
                  onClick={() => setAutoSyncBus((v) => !v)}
                  title="Auto-sync camera coordinates with live moving coach"
                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-display font-bold flex items-center gap-1 border transition-all ${
                    autoSyncBus
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10'
                  }`}
                >
                  <Radio
                    className={`w-3.5 h-3.5 ${
                      autoSyncBus ? 'animate-pulse text-emerald-500' : ''
                    }`}
                  />
                  <span className="hidden sm:inline">Live Sync</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowKeyConfig((v) => !v)}
                title="Configure Optional Google Maps JS API Key for In-App 360° Panorama"
                className={`p-2 rounded-xl border transition-colors ${
                  googleMapsApiKey
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/35'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10'
                }`}
              >
                <KeyRound className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                title={expanded ? 'Restore window' : 'Maximize viewer'}
                className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-white/10"
              >
                {expanded ? (
                  <Minimize2 className="w-4 h-4" />
                ) : (
                  <Maximize2 className="w-4 h-4" />
                )}
              </button>

              <button
                type="button"
                onClick={closeStreetView}
                aria-label="Close Google Earth & Street View"
                className="p-2 rounded-xl bg-rose-500/15 hover:bg-rose-500 text-rose-600 hover:text-white transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Optional Collapsible Google Maps API Key Bar */}
          {showKeyConfig && (
            <div className="px-5 py-3 bg-slate-100/95 dark:bg-slate-900/95 border-b border-slate-200 dark:border-white/10 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 text-xs">
              <div className="text-slate-600 dark:text-slate-300">
                <strong className="text-slate-900 dark:text-white">
                  Google Maps JS API Key (Optional):
                </strong>{' '}
                Add a key with Street View Static/JS API enabled to render interactive 360° WebGL Street View directly inside this pane. Without a key, keyless Google Hybrid Aerial + 1-Click 360° Street View Pano launch are active.
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <input
                  type="password"
                  value={keyDraft}
                  onChange={(e) => setKeyDraft(e.target.value)}
                  placeholder="AIzaSy..."
                  className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-mono text-xs w-56 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    setGoogleMapsApiKey(keyDraft);
                    setShowKeyConfig(false);
                  }}
                  className="px-3.5 py-1.5 rounded-xl bg-red-600 hover:bg-red-500 text-white font-display font-bold"
                >
                  Save Key
                </button>
              </div>
            </div>
          )}

          {/* Main Viewport */}
          <div className="relative flex-1 bg-slate-950 overflow-hidden">
            {activeTab === 'street_view' && googleMapsApiKey.trim() ? (
              <div className="w-full h-full relative">
                <div ref={panoContainerRef} className="w-full h-full" />
                {panoStatus === 'loading' && (
                  <div className="absolute inset-0 flex items-center justify-center bg-slate-950/80 text-white text-xs font-display font-bold gap-2">
                    <Sparkles className="w-4 h-4 text-amber-400 animate-spin" />
                    <span>Locating nearest Sri Lanka 360° Street View panorama…</span>
                  </div>
                )}
                {(panoStatus === 'no_coverage' || panoStatus === 'sdk_error') && (
                  <div className="absolute inset-0 flex flex-col">
                    <iframe
                      title="Google Street Corridor Hybrid View"
                      src={embedHybridStreetUrl}
                      className="w-full flex-1 border-0"
                      loading="lazy"
                      referrerPolicy="no-referrer-when-downgrade"
                    />
                    <div className="absolute top-4 left-4 right-4 max-w-lg rounded-2xl bg-slate-900/90 backdrop-blur-xl border border-white/15 p-3.5 text-white text-xs shadow-xl">
                      <div className="font-display font-extrabold text-amber-400">
                        {panoStatus === 'no_coverage'
                          ? 'No Outdoor Panorama Within 450m — Showing Ultra-Zoom Highway Aerial'
                          : 'Google Maps JS SDK Key Restricted — Showing Live Hybrid Corridor'}
                      </div>
                      <p className="text-[11px] text-slate-300 mt-1">
                        You can still launch Google&apos;s native 360° Street View viewer in a dedicated tab using the button below.
                      </p>
                    </div>
                  </div>
                )}
              </div>
            ) : activeTab === 'street_view' ? (
              /* Keyless Out-of-the-Box Mode: Ultra-Zoom Highway Hybrid View + Live 360° Heading HUD + Instant Native Street View Pano Launcher */
              <div className="w-full h-full relative">
                <iframe
                  title="Google Highway Close-Up Street Corridor"
                  src={embedHybridStreetUrl}
                  className="w-full h-full border-0"
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                />

                {/* Floating Cockpit Street View Telemetry & Native 360° Launcher Card */}
                <div className="absolute top-4 left-4 max-w-sm rounded-2xl bg-slate-950/88 backdrop-blur-xl border border-white/15 p-4 text-white shadow-2xl space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-300 text-[10.5px] font-display font-extrabold inline-flex items-center gap-1">
                      <Compass className="w-3 h-3" />
                      Highway Corridor · Heading {Math.round(heading)}°{' '}
                      {compassLabel(heading)}
                    </span>
                  </div>
                  <p className="text-[11.5px] text-slate-300 leading-relaxed">
                    Live Zoom-19 Google Highway Hybrid telemetry locked to{' '}
                    <strong className="text-white font-mono">
                      {lat.toFixed(5)}, {lng.toFixed(5)}
                    </strong>
                    . Launch interactive 360° curb-level Google Street View oriented to the coach&apos;s exact forward heading, or add a Google Maps JS key (<KeyRound className="w-3 h-3 inline" />) for inline WebGL panoramas.
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <a
                      href={streetViewExternalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-500 text-slate-950 font-display font-extrabold text-xs inline-flex items-center gap-1.5 shadow-lg"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Launch 360° Street View Pano</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    <a
                      href={googleEarth3dUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white font-display font-bold text-xs inline-flex items-center gap-1.5 border border-white/15"
                    >
                      <Globe2 className="w-3.5 h-3.5 text-sky-400" />
                      <span>3D Earth Orbit</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              </div>
            ) : activeTab === 'google_earth' ? (
              <div className="w-full h-full relative">
                <iframe
                  title="Google Earth Satellite 3D Aerial"
                  src={embedEarthUrl}
                  className="w-full h-full border-0"
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                />
                <div className="absolute top-4 left-4 rounded-2xl bg-slate-950/85 backdrop-blur-xl border border-white/15 p-3.5 text-white shadow-xl flex items-center gap-3">
                  <div>
                    <div className="text-xs font-display font-extrabold">
                      Google Earth Satellite Imagery
                    </div>
                    <div className="text-[11px] text-slate-300">
                      62° tilt 3D terrain orbit ready at {lat.toFixed(4)},{' '}
                      {lng.toFixed(4)}
                    </div>
                  </div>
                  <a
                    href={googleEarth3dUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3.5 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-display font-extrabold text-xs inline-flex items-center gap-1.5 shrink-0"
                  >
                    <Globe2 className="w-3.5 h-3.5" />
                    <span>Open Google Earth 3D Web</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            ) : (
              <div className="w-full h-full relative">
                <iframe
                  title="Google Maps Live Corridor"
                  src={embedRoadMapsUrl}
                  className="w-full h-full border-0"
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                />
                <div className="absolute top-4 left-4 rounded-2xl bg-slate-950/85 backdrop-blur-xl border border-white/15 p-3.5 text-white shadow-xl flex items-center gap-3">
                  <div>
                    <div className="text-xs font-display font-extrabold">
                      Google Maps Highway Navigation
                    </div>
                    <div className="text-[11px] text-slate-300">
                      {streetViewTarget.routeLabel || 'Sri Lanka Highway Network'}
                    </div>
                  </div>
                  <a
                    href={googleMapsRouteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-display font-extrabold text-xs inline-flex items-center gap-1.5 shrink-0"
                  >
                    <Navigation className="w-3.5 h-3.5" />
                    <span>Turn-by-Turn Directions</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            )}
          </div>

          {/* Bottom Coordinate & Quick Deep-Link Footer */}
          <div className="px-5 py-3 bg-white/90 dark:bg-slate-900/90 border-t border-slate-200/80 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-mono font-bold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700">
                {lat.toFixed(6)}° N, {lng.toFixed(6)}° E
              </span>
              <button
                type="button"
                onClick={handleCopyCoords}
                className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold inline-flex items-center gap-1 text-[11px]"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-500" /> Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" /> Copy GPS
                  </>
                )}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <a
                href={streetViewExternalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 font-display font-bold text-[11px] inline-flex items-center gap-1"
              >
                <Eye className="w-3.5 h-3.5" />
                Google Street View ↗
              </a>
              <a
                href={googleEarth3dUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 text-sky-700 dark:text-sky-300 font-display font-bold text-[11px] inline-flex items-center gap-1"
              >
                <Globe2 className="w-3.5 h-3.5" />
                Google Earth 3D ↗
              </a>
              <a
                href={googleMapsRouteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 font-display font-bold text-[11px] inline-flex items-center gap-1"
              >
                <MapIcon className="w-3.5 h-3.5" />
                Google Maps Route ↗
              </a>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
