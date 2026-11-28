import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Search,
  Bus as BusIcon,
  Globe2,
  Camera,
  Layers,
  BarChart3,
  Cpu,
  Settings,
  SunMoon,
  CheckCircle2,
  MapPin,
  CornerDownLeft,
  X,
} from 'lucide-react';
import { useActiveFleetBuses, useBusStore } from '../../store/useBusStore';
import { useHardwareStore } from '../../store/useHardwareStore';

interface CommandItem {
  id: string;
  category: 'Quick Action' | 'Sri Lanka City' | 'Fleet Coach';
  title: string;
  subtitle: string;
  icon: React.FC<{ className?: string }>;
  onSelect: () => void;
  secondaryAction?: {
    label: string;
    onClick: () => void;
  };
  tertiaryAction?: {
    label: string;
    onClick: () => void;
  };
}

const QUICK_CITIES: { name: string; lat: number; lng: number; region: string }[] =
  [
    { name: 'Colombo (Pettah Hub)', lat: 6.9344, lng: 79.8528, region: 'Western Province' },
    { name: 'Kandy Goods Shed', lat: 7.2906, lng: 80.6337, region: 'Central Province' },
    { name: 'Nuwara Eliya / Ramboda', lat: 6.9708, lng: 80.7672, region: 'Hill Country' },
    { name: 'Galle Central Stand', lat: 6.0328, lng: 80.2168, region: 'Southern Province' },
    { name: 'Matara E01 Terminal', lat: 5.9485, lng: 80.5469, region: 'Southern Province' },
    { name: 'Jaffna Central Stand', lat: 9.6615, lng: 80.0255, region: 'Northern Province' },
    { name: 'Trincomalee Harbour Stand', lat: 8.5711, lng: 81.2335, region: 'Eastern Province' },
    { name: 'Anuradhapura New Stand', lat: 8.3114, lng: 80.4037, region: 'North Central' },
  ];

export const CommandPaletteModal: React.FC = () => {
  const {
    showCommandPalette,
    setShowCommandPalette,
    setActiveMenuTab,
    setMapLayer,
    toggleMapOverlay,
    toggleTheme,
    acknowledgeAllAlerts,
    selectBus,
    setMapView,
    openStreetViewForBus,
    openStreetViewAtPoint,
  } = useBusStore();

  const { setCctvModalVehicleId } = useHardwareStore();
  const activeFleet = useActiveFleetBuses();

  const [query, setQuery] = useState<string>('');
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Global Ctrl+K / Cmd+K shortcut listener
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowCommandPalette(!useBusStore.getState().showCommandPalette);
      } else if (e.key === 'Escape' && useBusStore.getState().showCommandPalette) {
        setShowCommandPalette(false);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [setShowCommandPalette]);

  useEffect(() => {
    if (showCommandPalette) {
      setQuery('');
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [showCommandPalette]);

  const items = useMemo<CommandItem[]>(() => {
    const close = () => setShowCommandPalette(false);

    const actions: CommandItem[] = [
      {
        id: 'act-google-earth',
        category: 'Quick Action',
        title: 'Switch Live Map to Google Earth',
        subtitle: 'Google Earth hybrid aerial imagery with Sri Lanka highway labels',
        icon: Globe2,
        onSelect: () => {
          close();
          setActiveMenuTab('map');
          setMapLayer('google_earth');
        },
      },
      {
        id: 'act-google-satellite',
        category: 'Quick Action',
        title: 'Switch Live Map to Google Satellite',
        subtitle: 'Pure high-resolution Google orbital satellite imagery',
        icon: Layers,
        onSelect: () => {
          close();
          setActiveMenuTab('map');
          setMapLayer('google_satellite');
        },
      },
      {
        id: 'act-google-dark',
        category: 'Quick Action',
        title: 'Switch Live Map to Google Maps (Dark Mode)',
        subtitle: 'Google Maps night command road cartography',
        icon: Layers,
        onSelect: () => {
          close();
          setActiveMenuTab('map');
          setMapLayer('google_dark');
        },
      },
      {
        id: 'act-google-light',
        category: 'Quick Action',
        title: 'Switch Live Map to Google Maps (Light Mode)',
        subtitle: 'Google Maps standard daylight road cartography',
        icon: Layers,
        onSelect: () => {
          close();
          setActiveMenuTab('map');
          setMapLayer('google_light');
        },
      },
      {
        id: 'act-pegman',
        category: 'Quick Action',
        title: 'Activate Google Street View Pin Mode',
        subtitle: 'Click any road on Sri Lanka to open 360° Street View & Google Earth 3D',
        icon: Globe2,
        onSelect: () => {
          close();
          setActiveMenuTab('map');
          toggleMapOverlay('streetViewPegmanMode');
        },
      },
      {
        id: 'act-geofences',
        category: 'Quick Action',
        title: 'Toggle Geofences & Hill Hazard Zones on Map',
        subtitle: 'Show depot radii and Kadugannawa / Ramboda speed advisory zones',
        icon: Layers,
        onSelect: () => {
          close();
          setActiveMenuTab('map');
          toggleMapOverlay('showGeofences');
        },
      },
      {
        id: 'act-analytics',
        category: 'Quick Action',
        title: 'Open Enterprise Analytics & Digital Twin Health',
        subtitle: 'LKR diesel cost, CO₂ footprint, brake/tire wear & printable audit report',
        icon: BarChart3,
        onSelect: () => {
          close();
          setActiveMenuTab('analytics');
        },
      },
      {
        id: 'act-hardware',
        category: 'Quick Action',
        title: 'Open Hardware & 4-Channel Live MDVR CCTV Console',
        subtitle: 'Manage GT06/Teltonika GPS trackers and 2×2 video streams',
        icon: Cpu,
        onSelect: () => {
          close();
          setActiveMenuTab('hardware');
        },
      },
      {
        id: 'act-settings',
        category: 'Quick Action',
        title: 'Open Settings, Geofence Studio & Google API Key',
        subtitle: 'Switch EN / සිංහල / தமிழ் language, manage fleet & configure Google key',
        icon: Settings,
        onSelect: () => {
          close();
          setActiveMenuTab('manage');
        },
      },
      {
        id: 'act-theme',
        category: 'Quick Action',
        title: 'Toggle Dark / Light Glassmorphic Theme',
        subtitle: 'Switch control room visual contrast mode',
        icon: SunMoon,
        onSelect: () => {
          close();
          toggleTheme();
        },
      },
      {
        id: 'act-clear-alerts',
        category: 'Quick Action',
        title: 'Acknowledge All Unread Fleet Alerts',
        subtitle: 'Clear active overspeed, service, and fuel notification badges',
        icon: CheckCircle2,
        onSelect: () => {
          close();
          acknowledgeAllAlerts();
        },
      },
    ];

    const cities: CommandItem[] = QUICK_CITIES.map((c) => ({
      id: `city-${c.name}`,
      category: 'Sri Lanka City',
      title: `Fly to ${c.name}`,
      subtitle: `${c.region} · (${c.lat.toFixed(3)}, ${c.lng.toFixed(3)})`,
      icon: MapPin,
      onSelect: () => {
        close();
        setActiveMenuTab('map');
        setMapView([c.lat, c.lng], 12);
      },
      secondaryAction: {
        label: 'Street View',
        onClick: () => {
          close();
          openStreetViewAtPoint(c.lat, c.lng, 0, c.name, c.region);
        },
      },
    }));

    const coaches: CommandItem[] = activeFleet.map((b) => ({
      id: `bus-${b.id}`,
      category: 'Fleet Coach',
      title: `${b.numberPlate} — ${b.startTown} → ${b.endTown}`,
      subtitle: `${b.driverName} · ${b.speedKmh} km/h · Fuel ${b.fuelLevelPct}% · Near ${b.currentTown}`,
      icon: BusIcon,
      onSelect: () => {
        close();
        setActiveMenuTab('map');
        selectBus(b.id, true);
      },
      secondaryAction: {
        label: 'Street View',
        onClick: () => {
          close();
          openStreetViewForBus(b.id);
        },
      },
      tertiaryAction: {
        label: 'CCTV',
        onClick: () => {
          close();
          setCctvModalVehicleId(b.id);
        },
      },
    }));

    const q = query.trim().toLowerCase();
    if (!q) {
      return [...actions.slice(0, 6), ...coaches.slice(0, 8), ...cities.slice(0, 4)];
    }

    return [...coaches, ...actions, ...cities]
      .filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          item.subtitle.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q)
      )
      .slice(0, 24);
  }, [
    query,
    activeFleet,
    setShowCommandPalette,
    setActiveMenuTab,
    setMapLayer,
    toggleMapOverlay,
    toggleTheme,
    acknowledgeAllAlerts,
    selectBus,
    setMapView,
    openStreetViewForBus,
    openStreetViewAtPoint,
    setCctvModalVehicleId,
  ]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (!showCommandPalette) return null;

  return (
    <AnimatePresence>
      <div
        onClick={() => setShowCommandPalette(false)}
        className="fixed inset-0 z-[600] flex items-start justify-center pt-[10vh] px-4 bg-slate-950/60 backdrop-blur-md select-none"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: -10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: -10 }}
          transition={{ duration: 0.15 }}
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-2xl rounded-[28px] bg-white/95 dark:bg-[#0b1324]/95 backdrop-blur-2xl border border-white/90 dark:border-white/15 shadow-[0_28px_70px_rgba(0,0,0,0.55)] overflow-hidden"
        >
          {/* Search Input Bar */}
          <div className="px-5 py-4 border-b border-slate-200/80 dark:border-white/10 flex items-center gap-3">
            <Search className="w-5 h-5 text-red-500 shrink-0" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setActiveIndex((i) => Math.min(items.length - 1, i + 1));
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setActiveIndex((i) => Math.max(0, i - 1));
                } else if (e.key === 'Enter' && items[activeIndex]) {
                  e.preventDefault();
                  items[activeIndex].onSelect();
                }
              }}
              placeholder="Search 100 buses (WP ND-3302), drivers, cities, Street View, or commands…"
              className="flex-1 bg-transparent text-sm font-medium text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowCommandPalette(false)}
              className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Results List */}
          <div className="max-h-[58vh] overflow-y-auto p-2.5 space-y-1 no-scrollbar">
            {items.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                No matching coaches, cities, or commands found for &ldquo;{query}&rdquo;.
              </div>
            ) : (
              items.map((item, idx) => {
                const Icon = item.icon;
                const active = idx === activeIndex;
                return (
                  <div
                    key={item.id}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={item.onSelect}
                    className={`px-3.5 py-2.5 rounded-2xl cursor-pointer flex items-center justify-between gap-3 transition-colors ${
                      active
                        ? 'bg-red-500/12 dark:bg-red-500/20 border border-red-500/35'
                        : 'border border-transparent hover:bg-slate-100/70 dark:hover:bg-white/5'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                          active
                            ? 'bg-red-600 text-white shadow-sm'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-display font-extrabold text-slate-900 dark:text-white truncate">
                            {item.title}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 text-[9.5px] font-bold text-slate-500 dark:text-slate-400 shrink-0">
                            {item.category}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {item.subtitle}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {item.secondaryAction && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            item.secondaryAction?.onClick();
                          }}
                          className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500 text-amber-700 dark:text-amber-300 hover:text-slate-950 text-[10.5px] font-display font-bold transition-colors inline-flex items-center gap-1"
                        >
                          <Globe2 className="w-3 h-3" />
                          {item.secondaryAction.label}
                        </button>
                      )}
                      {item.tertiaryAction && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            item.tertiaryAction?.onClick();
                          }}
                          className="px-2 py-1 rounded-lg bg-slate-900 dark:bg-slate-700 text-white text-[10.5px] font-display font-bold inline-flex items-center gap-1"
                        >
                          <Camera className="w-3 h-3 text-red-400" />
                          {item.tertiaryAction.label}
                        </button>
                      )}
                      {active && (
                        <CornerDownLeft className="w-3.5 h-3.5 text-red-500 ml-1" />
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Footer Hints */}
          <div className="px-5 py-2.5 bg-slate-50/90 dark:bg-slate-900/80 border-t border-slate-200/80 dark:border-white/10 flex items-center justify-between text-[11px] text-slate-500">
            <div className="flex items-center gap-3">
              <span>
                <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-[10px]">
                  ↑↓
                </kbd>{' '}
                Navigate
              </span>
              <span>
                <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-[10px]">
                  Enter
                </kbd>{' '}
                Execute
              </span>
              <span>
                <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-[10px]">
                  Esc
                </kbd>{' '}
                Close
              </span>
            </div>
            <span className="font-display font-bold text-slate-400">
              LAL Command Search
            </span>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
