import React, { useMemo, useState } from 'react';
import {
  Bus as BusIcon,
  Plus,
  Trash2,
  AlertCircle,
  MapPin,
  Sun,
  Moon,
  Globe,
  CheckCircle2,
  ShieldAlert,
  Search,
  ChevronLeft,
  ChevronRight,
  X,
} from 'lucide-react';
import { useBusStore } from '../../store/useBusStore';
import {
  ALL_PROVINCES,
  SRI_LANKA_PROVINCES_DISTRICTS,
  validateSriLankaPlate,
} from '../../utils/geo';
import { TRANSLATIONS } from '../../i18n/translations';
import type {
  Geofence,
  LanguageCode,
  SriLankaProvince,
} from '../../types/bustrack';

const SRI_LANKA_LANGUAGES: {
  code: LanguageCode;
  nativeName: string;
  englishName: string;
  regionLabel: string;
}[] = [
  {
    code: 'en',
    nativeName: 'English',
    englishName: 'English',
    regionLabel: 'Sri Lanka (EN)',
  },
  {
    code: 'si',
    nativeName: 'සිංහල',
    englishName: 'Sinhala',
    regionLabel: 'ශ්‍රී ලංකාව (SI)',
  },
  {
    code: 'ta',
    nativeName: 'தமிழ்',
    englishName: 'Tamil',
    regionLabel: 'இலங்கை (TA)',
  },
];

const BUSES_PER_PAGE = 10;

export const AdminManagementView: React.FC = () => {
  const {
    buses,
    routes,
    geofences,
    theme,
    lang,
    mapOverlays,
    setLang,
    addBus,
    deleteBus,
    addGeofence,
    deleteGeofence,
    selectBus,
    setActiveMenuTab,
    setMapView,
    toggleMapOverlay,
    toggleTheme,
  } = useBusStore();

  const t = TRANSLATIONS[lang];
  const [tab, setTab] = useState<'buses' | 'geofences'>('buses');

  // Add Bus State
  const [plate, setPlate] = useState('');
  const [model, setModel] = useState('LAL Viking 54-Seater');
  const [routeId, setRouteId] = useState(routes[0]?.id || 'route-01');
  const [imei, setImei] = useState('');
  const [plateError, setPlateError] = useState<string | null>(null);
  const [busQuery, setBusQuery] = useState('');
  const [busPage, setBusPage] = useState(1);

  const filteredBuses = useMemo(() => {
    const q = busQuery.trim().toLowerCase();
    if (!q) return buses;
    return buses.filter(
      (bus) =>
        bus.numberPlate.toLowerCase().includes(q) ||
        bus.model.toLowerCase().includes(q) ||
        bus.startTown.toLowerCase().includes(q) ||
        bus.endTown.toLowerCase().includes(q) ||
        bus.routeNumber.toLowerCase().includes(q) ||
        bus.imei.toLowerCase().includes(q)
    );
  }, [buses, busQuery]);

  const totalBusPages = Math.max(
    1,
    Math.ceil(filteredBuses.length / BUSES_PER_PAGE)
  );
  const currentBusPage = Math.min(busPage, totalBusPages);
  const pageStartIndex = (currentBusPage - 1) * BUSES_PER_PAGE;
  const paginatedBuses = useMemo(
    () => filteredBuses.slice(pageStartIndex, pageStartIndex + BUSES_PER_PAGE),
    [filteredBuses, pageStartIndex]
  );

  // Add Geofence State
  const [geoName, setGeoName] = useState('');
  const [geoType, setGeoType] = useState<Geofence['type']>('depot');
  const [geoLat, setGeoLat] = useState('6.9344');
  const [geoLng, setGeoLng] = useState('79.8528');
  const [geoRadius, setGeoRadius] = useState('2500');
  const [geoProvince, setGeoProvince] = useState<SriLankaProvince>('Western');
  const [geoSpeedAdv, setGeoSpeedAdv] = useState('40');

  return (
    <div className="min-h-screen w-full bg-[#edf2f9] dark:bg-[#070c18] pt-[118px] md:pt-[134px] lg:pt-24 pb-8 lg:pb-12 pl-4 md:pl-6 lg:pl-24 pr-4 md:pr-6 overflow-x-hidden overflow-y-auto transition-colors duration-300">
      <div className="max-w-6xl mx-auto space-y-5">
        {/* Header Bar */}
        <div className="rounded-[28px] lal-glass-panel p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-display font-extrabold text-slate-900 dark:text-white">
              {t.settings.title}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {t.settings.subtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-2xl">
              <button
                type="button"
                onClick={() => setTab('buses')}
                className={`px-3.5 py-2 rounded-xl text-xs font-display font-bold flex items-center gap-1.5 ${
                  tab === 'buses'
                    ? 'bg-red-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <BusIcon className="w-4 h-4" />
                {t.settings.busesTab} ({buses.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('geofences')}
                className={`px-3.5 py-2 rounded-xl text-xs font-display font-bold flex items-center gap-1.5 ${
                  tab === 'geofences'
                    ? 'bg-red-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <ShieldAlert className="w-4 h-4" />
                Geofences ({geofences.length})
              </button>
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              className="px-3.5 py-2.5 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 flex items-center gap-2 text-xs font-display font-bold shadow-sm"
              title={t.settings.themeLabel}
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
              <span className="hidden md:inline">{t.settings.themeLabel}</span>
            </button>
          </div>
        </div>

        {/* Sri Lanka Trilingual Language Selector Card (English | සිංහල | தமிழ்) */}
        <div className="rounded-[28px] bg-white/88 dark:bg-slate-900/88 backdrop-blur-2xl border border-white/95 dark:border-slate-700/80 p-5 shadow-xl">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-2xl bg-red-500/10 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
                <Globe className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-display font-extrabold text-slate-900 dark:text-white">
                  {t.settings.languageLabel}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {t.settings.languageDesc}
                </p>
              </div>
            </div>

            <div
              role="radiogroup"
              aria-label={t.settings.languageLabel}
              className="grid grid-cols-3 gap-2.5 sm:w-auto w-full"
            >
              {SRI_LANKA_LANGUAGES.map((item) => {
                const isSelected = lang === item.code;
                return (
                  <button
                    key={item.code}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => setLang(item.code)}
                    className={`px-4 py-3 rounded-2xl border text-left transition-all flex items-center justify-between gap-3 ${
                      isSelected
                        ? 'bg-gradient-to-r from-red-600 to-red-500 text-white border-red-500 shadow-lg shadow-red-500/30'
                        : 'bg-white/90 dark:bg-slate-800/90 text-slate-800 dark:text-slate-100 border-slate-200/90 dark:border-slate-700 hover:border-red-300'
                    }`}
                  >
                    <div>
                      <div className="text-sm font-display font-extrabold leading-tight">
                        {item.nativeName}
                      </div>
                      <div
                        className={`text-[10.5px] font-medium mt-0.5 ${
                          isSelected
                            ? 'text-red-100'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {item.regionLabel}
                      </div>
                    </div>
                    {isSelected && (
                      <CheckCircle2 className="w-4 h-4 text-white shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* TAB 1: BUSES */}
        {tab === 'buses' && (
          <div className="rounded-3xl bg-white/85 dark:bg-slate-900/85 backdrop-blur-2xl border border-white/90 dark:border-slate-800 p-6 shadow-xl space-y-6">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!validateSriLankaPlate(plate)) {
                  setPlateError(
                    'Enter a valid Sri Lankan plate (e.g. NB-4521 or WP ND-3302)'
                  );
                  return;
                }
                setPlateError(null);
                addBus({ numberPlate: plate, model, routeId, imei });
                setPlate('');
                setImei('');
              }}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-start pb-6 border-b border-slate-200/70 dark:border-slate-800"
            >
              <div>
                <label className="text-xs font-bold text-slate-500 block mb-1">
                  Number Plate *
                </label>
                <input
                  type="text"
                  required
                  value={plate}
                  onChange={(e) => {
                    setPlate(e.target.value);
                    setPlateError(null);
                  }}
                  placeholder="WP ND-3302"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-mono font-bold uppercase"
                />
                {plateError && (
                  <span className="text-[11px] text-rose-500 mt-1 flex items-center gap-1">
                    <AlertCircle className="w-3 h-3 shrink-0" />
                    {plateError}
                  </span>
                )}
              </div>

              <div>
                <label className="text-xs font-bold text-slate-500 block mb-1">
                  Lanka Ashok Leyland Model
                </label>
                <select
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold"
                >
                  <option>LAL Viking 54-Seater</option>
                  <option>LAL Eagle Intercity AC</option>
                  <option>LAL Lynx Smart 42-Seater</option>
                  <option>LAL Oyster Highway Luxury</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-500 block mb-1">
                  Sri Lanka Route
                </label>
                <select
                  value={routeId}
                  onChange={(e) => setRouteId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold"
                >
                  {routes.map((r) => (
                    <option key={r.id} value={r.id}>
                      Rt {r.routeNumber}: {r.startTown} – {r.endTown}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-500 block mb-1">
                  GPS Device ID / IMEI *
                </label>
                <input
                  type="text"
                  required
                  value={imei}
                  onChange={(e) => setImei(e.target.value)}
                  placeholder="359632108412345"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-mono"
                />
              </div>

              <div className="pt-5">
                <button
                  type="submit"
                  className="w-full py-2.5 px-4 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-display font-bold flex items-center justify-center gap-1.5 shadow-sm"
                >
                  <Plus className="w-4 h-4" />
                  {t.settings.addBus}
                </button>
              </div>
            </form>

            {/* Quick Search Filter Bar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={busQuery}
                  onChange={(e) => {
                    setBusQuery(e.target.value);
                    setBusPage(1);
                  }}
                  placeholder="Filter by plate, model, or route..."
                  className="w-full pl-10 pr-9 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-red-500/30"
                />
                {busQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setBusQuery('');
                      setBusPage(1);
                    }}
                    aria-label="Clear filter"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="text-xs font-bold text-slate-500 dark:text-slate-400">
                {filteredBuses.length === 0
                  ? 'No matching buses'
                  : `Showing ${pageStartIndex + 1}–${Math.min(
                      pageStartIndex + BUSES_PER_PAGE,
                      filteredBuses.length
                    )} of ${filteredBuses.length}`}
              </div>
            </div>

            {paginatedBuses.length === 0 ? (
              <div className="py-10 text-center rounded-2xl bg-slate-50/80 dark:bg-slate-800/40 border border-dashed border-slate-200 dark:border-slate-700 text-xs text-slate-500 dark:text-slate-400">
                No buses match &ldquo;{busQuery}&rdquo;.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {paginatedBuses.map((bus) => (
                  <div
                    key={bus.id}
                    className="p-3.5 rounded-2xl bg-white/80 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-amber-400 text-slate-950 font-mono font-extrabold text-xs border border-slate-900">
                          {bus.numberPlate}
                        </span>
                        <span className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                          {bus.model}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-1 truncate">
                        {bus.startTown} → {bus.endTown} · {bus.speedKmh} km/h
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          selectBus(bus.id, true);
                          setActiveMenuTab('map');
                        }}
                        title="Show Bus on Map"
                        className="px-2.5 py-1.5 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-[11px] font-bold flex items-center gap-1"
                      >
                        <MapPin className="w-3.5 h-3.5" />
                        Locate
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteBus(bus.id)}
                        className="p-2 text-rose-500 hover:bg-rose-500/10 rounded-xl"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Pagination Footer */}
            {filteredBuses.length > BUSES_PER_PAGE && (
              <div className="pt-4 border-t border-slate-200/70 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs font-bold text-slate-500 dark:text-slate-400">
                  Page {currentBusPage} of {totalBusPages}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={currentBusPage <= 1}
                    onClick={() => setBusPage(Math.max(1, currentBusPage - 1))}
                    className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 disabled:opacity-40 disabled:pointer-events-none text-xs font-display font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 tap-target transition-colors"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={currentBusPage >= totalBusPages}
                    onClick={() =>
                      setBusPage(Math.min(totalBusPages, currentBusPage + 1))
                    }
                    className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 disabled:opacity-40 disabled:pointer-events-none text-xs font-display font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 tap-target transition-colors"
                  >
                    Next
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: GEOFENCES & HILL-COUNTRY HAZARD ZONES STUDIO */}
        {tab === 'geofences' && (
          <div className="rounded-3xl bg-white/85 dark:bg-slate-900/85 backdrop-blur-2xl border border-white/90 dark:border-slate-800 p-6 shadow-xl space-y-6">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!geoName.trim()) return;
                const latNum = Number(geoLat) || 6.9344;
                const lngNum = Number(geoLng) || 79.8528;
                const radNum = Math.max(300, Number(geoRadius) || 2000);
                const district =
                  SRI_LANKA_PROVINCES_DISTRICTS[geoProvince]?.[0] || 'Colombo';

                addGeofence({
                  name: geoName.trim(),
                  type: geoType,
                  lat: latNum,
                  lng: lngNum,
                  radiusMeters: radNum,
                  province: geoProvince,
                  district,
                  ...(geoType === 'hazard'
                    ? { speedAdvisoryKmh: Number(geoSpeedAdv) || 40 }
                    : {}),
                });
                setGeoName('');
              }}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end pb-6 border-b border-slate-200/70 dark:border-slate-800"
            >
              <div className="lg:col-span-2">
                <label className="text-xs font-bold text-slate-500 block mb-1">
                  Zone / Depot Name *
                </label>
                <input
                  type="text"
                  required
                  value={geoName}
                  onChange={(e) => setGeoName(e.target.value)}
                  placeholder="Kurunegala Service Hub"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-500 block mb-1">
                  Zone Type
                </label>
                <select
                  value={geoType}
                  onChange={(e) =>
                    setGeoType(e.target.value as Geofence['type'])
                  }
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold"
                >
                  <option value="depot">Depot Hub</option>
                  <option value="town">Town Terminal</option>
                  <option value="hazard">Hill Hazard Zone</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-500 block mb-1">
                  Lat / Lng
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="number"
                    step="0.0001"
                    value={geoLat}
                    onChange={(e) => setGeoLat(e.target.value)}
                    className="w-full px-2 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-mono"
                  />
                  <input
                    type="number"
                    step="0.0001"
                    value={geoLng}
                    onChange={(e) => setGeoLng(e.target.value)}
                    className="w-full px-2 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-500 block mb-1">
                  {geoType === 'hazard' ? 'Max km/h & Radius' : 'Province & Radius (m)'}
                </label>
                {geoType === 'hazard' ? (
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="number"
                      value={geoSpeedAdv}
                      onChange={(e) => setGeoSpeedAdv(e.target.value)}
                      placeholder="40"
                      className="w-full px-2 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-mono"
                    />
                    <input
                      type="number"
                      value={geoRadius}
                      onChange={(e) => setGeoRadius(e.target.value)}
                      className="w-full px-2 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-mono"
                    />
                  </div>
                ) : (
                  <select
                    value={geoProvince}
                    onChange={(e) =>
                      setGeoProvince(e.target.value as SriLankaProvince)
                    }
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold"
                  >
                    {ALL_PROVINCES.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <button
                type="submit"
                className="py-2.5 px-4 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-display font-bold flex items-center justify-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                Add Zone
              </button>
            </form>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {geofences.map((g) => (
                <div
                  key={g.id}
                  className="p-4 rounded-2xl bg-white/80 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-display font-extrabold uppercase ${
                          g.type === 'hazard'
                            ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                            : g.type === 'depot'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                              : 'bg-blue-500/15 text-blue-700 dark:text-blue-400'
                        }`}
                      >
                        {g.type}
                      </span>
                      <span className="text-xs font-display font-extrabold text-slate-900 dark:text-white truncate">
                        {g.name}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono mt-1">
                      {(g.radiusMeters / 1000).toFixed(1)} km · {g.district} (
                      {g.lat.toFixed(4)}, {g.lng.toFixed(4)})
                      {g.speedAdvisoryKmh
                        ? ` · Max ${g.speedAdvisoryKmh} km/h`
                        : ''}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        if (!mapOverlays.showGeofences) {
                          toggleMapOverlay('showGeofences');
                        }
                        setMapView([g.lat, g.lng], 13);
                        setActiveMenuTab('map');
                      }}
                      className="px-2.5 py-1.5 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-[11px] font-bold inline-flex items-center gap-1"
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      View Zone
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteGeofence(g.id)}
                      className="p-2 text-rose-500 hover:bg-rose-500/10 rounded-xl"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
