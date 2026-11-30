import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useBusStore } from './store/useBusStore';
import { LoginScreen } from './components/auth/LoginModal';
import { Navbar } from './components/layout/Navbar';
import { ToastStack } from './components/layout/ToastStack';
import { PassengerShareModal } from './components/layout/PassengerShareModal';
import { CommandPaletteModal } from './components/layout/CommandPaletteModal';
import { FleetMonitorView } from './components/fleet/FleetMonitorView';
import { HardwareView } from './components/hardware/HardwareView';
import { EnterpriseAnalyticsView } from './components/reports/EnterpriseAnalyticsView';
import { AlertsDrawer } from './components/alerts/AlertsView';
import { AdminManagementView } from './components/management/AdminManagementView';
import { CctvGridModal } from './components/cctv/CctvGridModal';
import { GoogleEarthStreetViewModal } from './components/map/GoogleEarthStreetViewModal';

export const App: React.FC = () => {
  const {
    isAuthenticated,
    activeMenuTab,
    mapFullscreen,
    setMapFullscreen,
    initRealtime,
  } = useBusStore();

  useEffect(() => {
    const cleanup = initRealtime();
    return cleanup;
  }, [initRealtime]);

  useEffect(() => {
    if (!mapFullscreen) return;
    let enteredNative = Boolean(document.fullscreenElement);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMapFullscreen(false);
        if (document.fullscreenElement) {
          void document.exitFullscreen?.().catch(() => {});
        }
      }
    };
    const onFsChange = () => {
      if (document.fullscreenElement) {
        enteredNative = true;
      } else if (enteredNative) {
        enteredNative = false;
        setMapFullscreen(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('fullscreenchange', onFsChange);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('fullscreenchange', onFsChange);
    };
  }, [mapFullscreen, setMapFullscreen]);

  if (!isAuthenticated) {
    return <LoginScreen />;
  }

  return (
    <div className="layout-root w-full relative overflow-hidden bg-[#edf2f9] dark:bg-[#070c18] text-slate-900 dark:text-slate-100 transition-colors duration-300">
      <Navbar />

      {/* Main content — full screen on map, padded on other views */}
      <main className="w-full h-full">
        <AnimatePresence mode="wait">
          <motion.div
            key={activeMenuTab}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="w-full h-full"
          >
            {activeMenuTab === 'map' && <FleetMonitorView />}
            {activeMenuTab === 'hardware' && <HardwareView />}
            {activeMenuTab === 'analytics' && <EnterpriseAnalyticsView />}
            {activeMenuTab === 'manage' && <AdminManagementView />}
          </motion.div>
        </AnimatePresence>
      </main>

      <AlertsDrawer />
      <CommandPaletteModal />
      <GoogleEarthStreetViewModal />
      <PassengerShareModal />
      <CctvGridModal />
      <ToastStack />
    </div>
  );
};

export default App;
