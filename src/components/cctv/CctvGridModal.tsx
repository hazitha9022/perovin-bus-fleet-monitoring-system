import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import Hls from 'hls.js';
import {
  Camera,
  Maximize2,
  Minimize2,
  RefreshCw,
  ShieldCheck,
  VideoOff,
  Wifi,
  X,
  LayoutGrid,
  Columns,
  Eye,
  Volume2,
  VolumeX,
  Globe2,
  Gauge,
  MapPin,
  Radio,
} from 'lucide-react';
import { useHardwareStore } from '../../store/useHardwareStore';
import { useActiveFleetBuses, useBusStore } from '../../store/useBusStore';
import type {
  CctvChannelConfig,
  CctvQualityProfile,
  CctvStreamAuthorizationResponse,
  SystemOperatingMode,
} from '../../types/hardware';
import type { Bus } from '../../types/bustrack';

type MatrixLayout = 'quad' | 'cinema' | 'single';

interface TileProps {
  vehicleId: string;
  plate: string;
  busTelemetry: Bus | null;
  systemMode: SystemOperatingMode;
  channelConfig: CctvChannelConfig;
  nightVision: boolean;
  isPrimaryFocus: boolean;
  layoutMode: MatrixLayout;
  slstStamp: string;
  onPromoteOrToggleSingle: () => void;
}

const DEFAULT_CHANNEL_NAMES: Record<1 | 2 | 3 | 4, string> = {
  1: 'Front ADAS Highway Cam',
  2: 'Passenger Cabin Interior',
  3: 'Rear Blindspot & Reverse',
  4: 'Driver Cockpit & Stepwell',
};

const CHANNEL_BITRATES: Record<1 | 2 | 3 | 4, string> = {
  1: '3.2 Mbps · 30fps',
  2: '2.1 Mbps · 25fps',
  3: '2.4 Mbps · 25fps',
  4: '1.8 Mbps · 25fps',
};

/**
 * Animated 60fps Demo Telemetry Feed Canvas so Demo Mode renders a rich, clearly-labeled
 * 4-angle coach MDVR preview driven by live coach speed, occupancy & engine telemetry.
 */
const DemoMdvrCanvas: React.FC<{
  channel: 1 | 2 | 3 | 4;
  bus: Bus | null;
  nightVision: boolean;
}> = ({ channel, bus, nightVision }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const busRef = useRef<Bus | null>(bus);
  busRef.current = bus;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let phase = 0;

    const render = () => {
      const b = busRef.current;
      const spd = b?.speedKmh ?? 52;
      const pax = b?.passengerCount ?? 32;
      const cap = b?.seatCapacity ?? 54;
      const rpm = b?.engineRpm ?? 1520;
      const safety = b?.driverSafetyScore ?? 92;

      const w = canvas.width;
      const h = canvas.height;
      phase = (phase + Math.max(0.4, spd * 0.045)) % 120;

      // Base sky / interior backdrop
      const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
      if (nightVision) {
        bgGrad.addColorStop(0, '#021a12');
        bgGrad.addColorStop(0.5, '#04291d');
        bgGrad.addColorStop(1, '#01110b');
      } else if (channel === 1 || channel === 3) {
        bgGrad.addColorStop(0, '#091529');
        bgGrad.addColorStop(0.46, '#162a4a');
        bgGrad.addColorStop(0.47, '#0d1624');
        bgGrad.addColorStop(1, '#070b14');
      } else {
        bgGrad.addColorStop(0, '#0c1322');
        bgGrad.addColorStop(1, '#050911');
      }
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);

      const accent = nightVision ? '#34d399' : '#38bdf8';
      const warnAccent = nightVision ? '#6ee7b7' : '#fbbf24';

      if (channel === 1 || channel === 3) {
        // Highway perspective lane geometry (CH 1 Front ADAS / CH 3 Rear Reverse)
        const horizonY = Math.round(h * 0.46);

        // Distant Sri Lanka hill silhouette
        ctx.fillStyle = nightVision
          ? 'rgba(16, 185, 129, 0.12)'
          : 'rgba(30, 58, 95, 0.45)';
        ctx.beginPath();
        ctx.moveTo(0, horizonY);
        ctx.quadraticCurveTo(w * 0.25, horizonY - 26, w * 0.5, horizonY - 10);
        ctx.quadraticCurveTo(w * 0.78, horizonY - 32, w, horizonY - 6);
        ctx.lineTo(w, horizonY);
        ctx.closePath();
        ctx.fill();

        // Asphalt trapezoid
        ctx.fillStyle = nightVision ? '#031f16' : '#0f172a';
        ctx.beginPath();
        ctx.moveTo(w * 0.42, horizonY);
        ctx.lineTo(w * 0.58, horizonY);
        ctx.lineTo(w * 0.96, h);
        ctx.lineTo(w * 0.04, h);
        ctx.closePath();
        ctx.fill();

        // Road shoulder edge lines
        ctx.strokeStyle = nightVision
          ? 'rgba(52, 211, 153, 0.65)'
          : 'rgba(226, 232, 240, 0.6)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(w * 0.42, horizonY);
        ctx.lineTo(w * 0.06, h);
        ctx.moveTo(w * 0.58, horizonY);
        ctx.lineTo(w * 0.94, h);
        ctx.stroke();

        // Animated center highway dashes
        ctx.strokeStyle = warnAccent;
        ctx.lineWidth = 2.5;
        const dirPhase = channel === 1 ? phase : 120 - phase;
        for (let i = 0; i < 6; i++) {
          const t1 = ((i * 20 + dirPhase * 0.85) % 120) / 120;
          const t2 = Math.min(1, t1 + 0.09);
          if (t2 <= t1) continue;
          const y1 = horizonY + Math.pow(t1, 1.8) * (h - horizonY);
          const y2 = horizonY + Math.pow(t2, 1.8) * (h - horizonY);
          ctx.beginPath();
          ctx.moveTo(w * 0.5, y1);
          ctx.lineTo(w * 0.5, y2);
          ctx.stroke();
        }

        if (channel === 1) {
          // CH 01 Forward ADAS Lane & Headway Target Reticle
          const boxW = 66;
          const boxH = 44;
          const bx = w * 0.5 - boxW / 2;
          const by = horizonY + 18;
          ctx.strokeStyle = accent;
          ctx.lineWidth = 1.4;
          ctx.strokeRect(bx, by, boxW, boxH);

          ctx.fillStyle = nightVision
            ? 'rgba(16,185,129,0.18)'
            : 'rgba(56,189,248,0.15)';
          ctx.fillRect(bx, by, boxW, boxH);

          ctx.fillStyle = accent;
          ctx.font = 'bold 9px "JetBrains Mono", monospace';
          ctx.fillText(
            spd > 0 ? `ADAS LOCK · ${Math.max(24, 65 - Math.round(spd * 0.3))}m` : 'STATIONARY',
            bx - 12,
            by - 5
          );
        } else {
          // CH 03 Rear Ultrasonic Reversing Guidelines
          const guidelines = [
            { ratio: 0.64, color: '#22c55e', label: '3.0m' },
            { ratio: 0.78, color: '#f59e0b', label: '1.5m' },
            { ratio: 0.9, color: '#ef4444', label: '0.6m' },
          ];
          for (const g of guidelines) {
            const gy = h * g.ratio;
            const halfSpan = (gy - horizonY) * 0.62 + 36;
            ctx.strokeStyle = nightVision ? '#34d399' : g.color;
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.moveTo(w * 0.5 - halfSpan, gy);
            ctx.lineTo(w * 0.5 + halfSpan, gy);
            ctx.stroke();
            ctx.fillStyle = nightVision ? '#6ee7b7' : g.color;
            ctx.font = 'bold 9px "JetBrains Mono", monospace';
            ctx.fillText(g.label, w * 0.5 + halfSpan + 5, gy + 3);
          }
        }
      } else if (channel === 2) {
        // CH 02 Passenger Cabin Seating Matrix & Occupancy Sensor Overlay
        const rows = 8;
        const startX = w * 0.24;
        const rowH = (h * 0.56) / rows;
        const startY = h * 0.27;

        // Center aisle runner
        ctx.fillStyle = nightVision
          ? 'rgba(16,185,129,0.08)'
          : 'rgba(148,163,184,0.08)';
        ctx.fillRect(w * 0.46, startY, w * 0.08, h * 0.56);

        let seatIdx = 0;
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < 4; c++) {
            seatIdx++;
            const isOcc = seatIdx <= pax;
            const sx =
              c < 2
                ? startX + c * (w * 0.1)
                : w * 0.56 + (c - 2) * (w * 0.1);
            const sy = startY + r * rowH;
            ctx.fillStyle = isOcc
              ? nightVision
                ? 'rgba(52,211,153,0.75)'
                : 'rgba(16,185,129,0.72)'
              : 'rgba(71,85,105,0.35)';
            ctx.fillRect(sx, sy, w * 0.075, rowH * 0.68);
          }
        }

        ctx.fillStyle = accent;
        ctx.font = 'bold 10px "JetBrains Mono", monospace';
        ctx.fillText(
          `CABIN AI COUNT: ${pax}/${cap} SEATS · ${b?.cabinTempC ?? 24}°C`,
          w * 0.21,
          h * 0.23
        );
      } else {
        // CH 04 Driver Cockpit & Pneumatic Door Stepwell Telemetry
        const cx = w * 0.32;
        const cy = h * 0.54;
        const rad = Math.min(w, h) * 0.22;

        // RPM / Tachometer Ring
        ctx.strokeStyle = 'rgba(148,163,184,0.22)';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(cx, cy, rad, Math.PI * 0.75, Math.PI * 2.25);
        ctx.stroke();

        const rpmNorm = Math.min(1, rpm / 2400);
        ctx.strokeStyle = accent;
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(
          cx,
          cy,
          rad,
          Math.PI * 0.75,
          Math.PI * (0.75 + 1.5 * rpmNorm)
        );
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 12px "JetBrains Mono", monospace';
        ctx.fillText(`${rpm}`, cx - 18, cy + 4);
        ctx.fillStyle = '#94a3b8';
        ctx.font = '9px "JetBrains Mono", monospace';
        ctx.fillText('CAN RPM', cx - 20, cy + 16);

        // Right-side Driver & Door Diagnostics
        const rx = w * 0.56;
        ctx.fillStyle = accent;
        ctx.font = 'bold 10px "JetBrains Mono", monospace';
        ctx.fillText(`STEPWELL DOOR: ${spd > 2 ? 'LOCKED' : 'STANDBY'}`, rx, h * 0.36);
        ctx.fillStyle = '#e2e8f0';
        ctx.fillText(`DRIVER SCORE : ${safety}/100`, rx, h * 0.49);
        ctx.fillText(`FATIGUE DSM  : NORMAL`, rx, h * 0.62);
        ctx.fillStyle = warnAccent;
        ctx.fillText(`J1939 BUS    : ONLINE`, rx, h * 0.75);
      }

      // Subtle CRT/MDVR horizontal scanlines
      ctx.fillStyle = 'rgba(255,255,255,0.025)';
      for (let y = 0; y < h; y += 4) {
        ctx.fillRect(0, y, w, 1);
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [channel, nightVision]);

  return (
    <canvas
      ref={canvasRef}
      width={480}
      height={270}
      className="absolute inset-0 w-full h-full object-cover"
    />
  );
};

const CctvChannelTile: React.FC<TileProps> = ({
  vehicleId,
  plate,
  busTelemetry,
  systemMode,
  channelConfig,
  nightVision,
  isPrimaryFocus,
  layoutMode,
  slstStamp,
  onPromoteOrToggleSingle,
}) => {
  const { authToken } = useBusStore();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const tileRootRef = useRef<HTMLDivElement | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const attemptRef = useRef<number>(0);

  const [quality, setQuality] = useState<CctvQualityProfile>(
    channelConfig.preferredQuality || 'main'
  );
  const [muted, setMuted] = useState<boolean>(true);
  const [shutterFlash, setShutterFlash] = useState<boolean>(false);
  const [tileState, setTileState] = useState<
    'connecting' | 'live' | 'offline' | 'error' | 'demo_preview'
  >(systemMode === 'demo' ? 'demo_preview' : 'connecting');
  const [statusMessage, setStatusMessage] = useState<string>(
    systemMode === 'demo'
      ? 'Simulated MDVR telemetry preview'
      : 'Negotiating secure stream authorization...'
  );
  const [reloadNonce, setReloadNonce] = useState<number>(0);

  const cleanupMedia = useCallback(async () => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (pcRef.current) {
      try {
        pcRef.current.close();
      } catch {
        // ignore close errors
      }
      pcRef.current = null;
    }
    if (hlsRef.current) {
      try {
        hlsRef.current.destroy();
      } catch {
        // ignore destroy errors
      }
      hlsRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
      videoRef.current.removeAttribute('src');
      videoRef.current.load();
    }
    const sid = sessionIdRef.current;
    sessionIdRef.current = null;
    if (sid && authToken) {
      try {
        await fetch('/api/hardware/cctv/stop', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ sessionId: sid }),
        });
      } catch {
        // best-effort audit close
      }
    }
  }, [authToken]);

  useEffect(() => {
    let cancelled = false;

    const scheduleAutoReconnect = (reason: string) => {
      if (cancelled || systemMode !== 'real_hardware') return;
      attemptRef.current += 1;
      const delayMs = Math.min(15_000, 2000 * attemptRef.current);
      setTileState('offline');
      setStatusMessage(
        `${reason} — reconnecting in ${Math.round(delayMs / 1000)}s...`
      );
      reconnectTimerRef.current = setTimeout(() => {
        if (!cancelled) setReloadNonce((n) => n + 1);
      }, delayMs);
    };

    const connectWebRtcWhep = async (whepProxyUrl: string): Promise<boolean> => {
      if (typeof RTCPeerConnection === 'undefined') return false;
      const pc = new RTCPeerConnection({
        iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
      });
      pcRef.current = pc;
      pc.addTransceiver('video', { direction: 'recvonly' });
      pc.addTransceiver('audio', { direction: 'recvonly' });

      pc.ontrack = (ev) => {
        if (videoRef.current && ev.streams[0]) {
          videoRef.current.srcObject = ev.streams[0];
          setTileState('live');
          setStatusMessage('WebRTC low-latency stream active');
          attemptRef.current = 0;
        }
      };

      pc.onconnectionstatechange = () => {
        if (
          pc.connectionState === 'failed' ||
          pc.connectionState === 'disconnected'
        ) {
          scheduleAutoReconnect('WebRTC connection dropped');
        }
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      const sdpRes = await fetch(whepProxyUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/sdp' },
        body: pc.localDescription?.sdp || offer.sdp,
      });

      if (!sdpRes.ok) {
        return false;
      }
      const answerSdp = await sdpRes.text();
      await pc.setRemoteDescription({ type: 'answer', sdp: answerSdp });
      return true;
    };

    const connectHls = (hlsUrl: string) => {
      const video = videoRef.current;
      if (!video) return;
      if (Hls.isSupported()) {
        const hls = new Hls({ lowLatencyMode: true, enableWorker: true });
        hlsRef.current = hls;
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          void video.play().catch(() => {});
          setTileState('live');
          setStatusMessage('HLS low-latency stream active');
          attemptRef.current = 0;
        });
        hls.on(Hls.Events.ERROR, (_ev, data) => {
          if (data.fatal) {
            scheduleAutoReconnect('HLS upstream stream interrupted');
          }
        });
        hls.loadSource(hlsUrl);
        hls.attachMedia(video);
      } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = hlsUrl;
        void video.play().catch(() => {});
        setTileState('live');
      } else {
        setTileState('error');
        setStatusMessage('Browser does not support MSE HLS playback.');
      }
    };

    const startStream = async () => {
      await cleanupMedia();
      if (cancelled) return;

      if (systemMode === 'demo') {
        setTileState('demo_preview');
        setStatusMessage('Simulated 4-CH MDVR telemetry preview');
        if (authToken) {
          void fetch('/api/hardware/cctv/authorize', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${authToken}`,
            },
            body: JSON.stringify({
              vehicleId,
              channelNumber: channelConfig.channelNumber,
              quality,
            }),
          }).catch(() => {});
        }
        return;
      }

      if (!channelConfig.enabled) {
        setTileState('offline');
        setStatusMessage('Channel disabled by administrator.');
        return;
      }

      setTileState('connecting');
      setStatusMessage('Authorizing short-lived stream token...');

      try {
        if (!authToken) {
          setTileState('error');
          setStatusMessage('Session expired — please sign in again.');
          return;
        }
        const authRes = await fetch('/api/hardware/cctv/authorize', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({
            vehicleId,
            channelNumber: channelConfig.channelNumber,
            quality,
          }),
        });
        const data = (await authRes.json()) as CctvStreamAuthorizationResponse & {
          error?: string;
        };

        if (cancelled) return;

        if (!authRes.ok || !data.authorized) {
          setTileState(data.status === 'error' ? 'error' : 'offline');
          setStatusMessage(
            data.reason || data.error || 'CAMERA OFFLINE — MDVR stream unavailable.'
          );
          if (authRes.status !== 401 && authRes.status !== 403) {
            scheduleAutoReconnect(data.reason || 'CAMERA OFFLINE');
          }
          return;
        }

        if (data.sessionId) {
          sessionIdRef.current = data.sessionId;
        }

        if (data.webrtcWhepProxyUrl) {
          const webrtcOk = await connectWebRtcWhep(data.webrtcWhepProxyUrl);
          if (webrtcOk) return;
          if (data.hlsProxyUrl) {
            connectHls(data.hlsProxyUrl);
            return;
          }
          scheduleAutoReconnect('WebRTC handshake failed');
          return;
        }

        if (data.hlsProxyUrl) {
          connectHls(data.hlsProxyUrl);
          return;
        }

        setTileState('offline');
        setStatusMessage('CAMERA OFFLINE — No WebRTC/HLS proxy path returned.');
      } catch (err) {
        if (!cancelled) {
          scheduleAutoReconnect((err as Error).message || 'Stream error');
        }
      }
    };

    void startStream();

    return () => {
      cancelled = true;
      void cleanupMedia();
    };
  }, [
    vehicleId,
    systemMode,
    channelConfig.channelNumber,
    channelConfig.enabled,
    quality,
    authToken,
    reloadNonce,
    cleanupMedia,
  ]);

  const handleCaptureSnapshot = () => {
    setShutterFlash(true);
    setTimeout(() => setShutterFlash(false), 180);

    const out = document.createElement('canvas');
    out.width = 640;
    out.height = 360;
    const ctx = out.getContext('2d');
    if (!ctx) return;

    const innerCanvas = tileRootRef.current?.querySelector('canvas');
    if (tileState === 'live' && videoRef.current) {
      ctx.drawImage(videoRef.current, 0, 0, out.width, out.height);
    } else if (innerCanvas) {
      ctx.drawImage(innerCanvas, 0, 0, out.width, out.height);
    } else {
      ctx.fillStyle = '#090d16';
      ctx.fillRect(0, 0, out.width, out.height);
    }

    ctx.fillStyle = 'rgba(2, 6, 23, 0.75)';
    ctx.fillRect(0, out.height - 30, out.width, 30);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 12px monospace';
    ctx.fillText(
      `LAL MDVR · ${plate} · CH 0${channelConfig.channelNumber} · ${slstStamp} SLST`,
      12,
      out.height - 10
    );

    const url = out.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `LAL-CCTV-${plate.replace(/\s+/g, '-')}-CH0${
      channelConfig.channelNumber
    }.png`;
    a.click();
  };

  const chLabel =
    channelConfig.label || DEFAULT_CHANNEL_NAMES[channelConfig.channelNumber];

  const latText = busTelemetry ? busTelemetry.lat.toFixed(4) : '6.9344';
  const lngText = busTelemetry ? busTelemetry.lng.toFixed(4) : '79.8528';
  const spdText = busTelemetry ? busTelemetry.speedKmh : 0;

  return (
    <div
      ref={tileRootRef}
      onDoubleClick={onPromoteOrToggleSingle}
      className={`group relative rounded-2xl overflow-hidden bg-[#050912] border transition-all flex flex-col justify-between select-none ${
        layoutMode === 'single'
          ? 'min-h-[440px]'
          : layoutMode === 'cinema' && isPrimaryFocus
            ? 'lg:col-span-2 lg:row-span-3 min-h-[420px]'
            : layoutMode === 'cinema'
              ? 'min-h-[134px]'
              : 'min-h-[228px]'
      } ${
        tileState === 'live'
          ? 'border-emerald-500/60 shadow-[0_0_26px_rgba(16,185,129,0.2)]'
          : tileState === 'demo_preview'
            ? nightVision
              ? 'border-emerald-500/45 shadow-[0_0_24px_rgba(16,185,129,0.12)]'
              : 'border-sky-500/35 hover:border-amber-400/60'
            : 'border-white/10'
      }`}
    >
      {/* Shutter Flash Feedback */}
      {shutterFlash && (
        <div className="absolute inset-0 z-30 bg-white/80 pointer-events-none" />
      )}

      {/* Real WebRTC / HLS Video Element */}
      <video
        ref={videoRef}
        autoPlay
        muted={muted}
        playsInline
        className={`absolute inset-0 w-full h-full object-cover bg-black ${
          nightVision ? 'sepia hue-rotate-[95deg] saturate-200 contrast-125' : ''
        } ${tileState === 'live' ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
      />

      {/* Animated Demo Telemetry Canvas (Only When in Demo Mode) */}
      {tileState === 'demo_preview' && (
        <DemoMdvrCanvas
          channel={channelConfig.channelNumber}
          bus={busTelemetry}
          nightVision={nightVision}
        />
      )}

      {/* Precision Viewfinder Corner Reticles */}
      <div className="pointer-events-none absolute inset-2.5 z-10 opacity-45">
        <div className="absolute top-0 left-0 w-3 h-3 border-t-2 border-l-2 border-white/60" />
        <div className="absolute top-0 right-0 w-3 h-3 border-t-2 border-r-2 border-white/60" />
        <div className="absolute bottom-0 left-0 w-3 h-3 border-b-2 border-l-2 border-white/60" />
        <div className="absolute bottom-0 right-0 w-3 h-3 border-b-2 border-r-2 border-white/60" />
      </div>

      {/* Top Broadcast OSD Header Bar */}
      <div className="relative z-20 flex items-center justify-between gap-2 px-3 py-2 bg-gradient-to-b from-slate-950/90 via-slate-950/65 to-transparent">
        <div className="flex items-center gap-2 min-w-0">
          <span className="px-2 py-0.5 rounded-md bg-red-600/90 text-white font-mono font-black text-[10px] tracking-wider shrink-0 shadow-sm">
            CAM 0{channelConfig.channelNumber}
          </span>
          <span className="text-xs font-display font-bold text-white drop-shadow truncate">
            {chLabel}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {tileState === 'live' ? (
            <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 text-[9.5px] font-mono font-extrabold flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              REC · LIVE
            </span>
          ) : tileState === 'demo_preview' ? (
            <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/45 text-amber-300 text-[9.5px] font-mono font-extrabold flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
              SIM HUD
            </span>
          ) : tileState === 'connecting' ? (
            <span className="px-2 py-0.5 rounded-full bg-sky-500/20 border border-sky-400/40 text-sky-300 text-[9.5px] font-mono font-bold">
              SYNCING
            </span>
          ) : (
            <span className="px-2 py-0.5 rounded-full bg-rose-500/20 border border-rose-400/40 text-rose-300 text-[9.5px] font-mono font-extrabold">
              NO SIGNAL
            </span>
          )}

          <select
            aria-label={`Stream quality for channel ${channelConfig.channelNumber}`}
            value={quality}
            onChange={(e) => setQuality(e.target.value as CctvQualityProfile)}
            className="hidden sm:block bg-slate-900/90 text-slate-200 border border-white/15 rounded-lg px-2 py-0.5 text-[10px] font-mono whitespace-nowrap shrink-0 focus:outline-none"
          >
            <option value="main">1080p</option>
            <option value="sub">4G SD</option>
          </select>

          <button
            type="button"
            onClick={handleCaptureSnapshot}
            title="Capture PNG Snapshot Frame"
            className="p-1 rounded-lg bg-slate-900/85 hover:bg-slate-800 text-slate-200 border border-white/10"
          >
            <Camera className="w-3.5 h-3.5" />
          </button>

          {tileState === 'live' && (
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              title={muted ? 'Unmute cabin audio' : 'Mute cabin audio'}
              className="p-1 rounded-lg bg-slate-900/85 hover:bg-slate-800 text-slate-200 border border-white/10"
            >
              {muted ? (
                <VolumeX className="w-3.5 h-3.5" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              attemptRef.current = 0;
              setReloadNonce((n) => n + 1);
            }}
            title="Reconnect channel"
            className="p-1 rounded-lg bg-slate-900/85 hover:bg-slate-800 text-slate-200 border border-white/10"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onPromoteOrToggleSingle}
            title={
              layoutMode === 'single' ? 'Return to Quad 2×2' : 'Focus Channel'
            }
            className="p-1 rounded-lg bg-slate-900/85 hover:bg-slate-800 text-slate-200 border border-white/10"
          >
            {layoutMode === 'single' ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Center Status State ONLY When Offline / Connecting in Real Hardware Mode */}
      {tileState !== 'live' && tileState !== 'demo_preview' && (
        <div className="relative z-10 flex-1 flex flex-col items-center justify-center p-4 text-center space-y-2 bg-slate-950/85">
          {tileState === 'connecting' ? (
            <div className="w-9 h-9 rounded-full border-2 border-sky-500/30 border-t-sky-400 animate-spin" />
          ) : (
            <div className="w-10 h-10 rounded-2xl bg-rose-500/15 border border-rose-500/40 flex items-center justify-center text-rose-400">
              <VideoOff className="w-5 h-5" />
            </div>
          )}
          <div className="text-xs font-display font-extrabold text-white tracking-wide">
            {tileState === 'connecting'
              ? 'Establishing Encrypted WebRTC/HLS Session…'
              : 'MDVR CHANNEL OFFLINE'}
          </div>
          <p className="text-[11px] text-slate-400 max-w-xs leading-snug">
            {statusMessage}
          </p>
        </div>
      )}

      {/* Bottom Security OSD Timestamp, GPS & Bitrate Bar */}
      <div className="relative z-20 px-3 py-1.5 bg-gradient-to-t from-slate-950/95 via-slate-950/75 to-transparent flex items-center justify-between gap-2 text-[10px] font-mono text-slate-300 tabular-nums">
        <div className="truncate">
          <span className="text-amber-300 font-bold">{plate}</span> ·{' '}
          <span>{slstStamp} SLST</span> ·{' '}
          <span className="hidden sm:inline text-slate-400">
            {latText}°N {lngText}°E · {spdText} KM/H
          </span>
        </div>
        <span className="flex items-center gap-1 text-emerald-400 shrink-0">
          <Wifi className="w-3 h-3" />
          {CHANNEL_BITRATES[channelConfig.channelNumber]}
        </span>
      </div>
    </div>
  );
};

export const CctvGridModal: React.FC = () => {
  const {
    systemMode,
    vehicles,
    cctvModalVehicleId,
    setCctvModalVehicleId,
  } = useHardwareStore();
  const { openStreetViewForBus } = useBusStore();
  const activeFleet = useActiveFleetBuses();

  const [layoutMode, setLayoutMode] = useState<MatrixLayout>('quad');
  const [focusedCh, setFocusedCh] = useState<1 | 2 | 3 | 4>(1);
  const [nightVision, setNightVision] = useState<boolean>(false);
  const [theaterFullscreen, setTheaterFullscreen] = useState<boolean>(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!cctvModalVehicleId) return;
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [cctvModalVehicleId]);

  const slstStamp = useMemo(() => {
    const d = new Date(nowMs);
    return d.toLocaleTimeString('en-GB', {
      timeZone: 'Asia/Colombo',
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  }, [nowMs]);

  if (!cctvModalVehicleId) return null;

  const realVehicle = vehicles.find((v) => v.id === cctvModalVehicleId) || null;
  const activeBus =
    activeFleet.find((b) => b.id === cctvModalVehicleId) || null;

  const titlePlate =
    realVehicle?.registrationNumber ||
    activeBus?.numberPlate ||
    cctvModalVehicleId;
  const subtitleCode = realVehicle
    ? `${realVehicle.vehicleCode} · ${realVehicle.model} · MDVR ${
        realVehicle.mdvrDevice?.mdvrDeviceId || 'UNASSIGNED'
      }`
    : `${activeBus?.model || 'Lanka Ashok Leyland Coach'} · ${
        activeBus?.driverName || 'Operator'
      }`;

  const channels: CctvChannelConfig[] =
    realVehicle?.mdvrDevice?.channels &&
    realVehicle.mdvrDevice.channels.length === 4
      ? realVehicle.mdvrDevice.channels
      : ([1, 2, 3, 4] as const).map((ch) => ({
          id: `fallback-ch-${ch}`,
          mdvrId: 'unassigned',
          channelNumber: ch,
          label: DEFAULT_CHANNEL_NAMES[ch],
          enabled: true,
          streamPath: '',
          subStreamPath: '',
          preferredQuality: 'main',
          status: 'offline',
          lastFrameAt: null,
          lastError: null,
        }));

  // Order channels so focusedCh leads in Cinema 1+3 mode
  const orderedChannels =
    layoutMode === 'single'
      ? channels.filter((c) => c.channelNumber === focusedCh)
      : layoutMode === 'cinema'
        ? [
            ...channels.filter((c) => c.channelNumber === focusedCh),
            ...channels.filter((c) => c.channelNumber !== focusedCh),
          ]
        : channels;

  return (
    <AnimatePresence>
      <div
        onClick={() => setCctvModalVehicleId(null)}
        className="fixed inset-0 z-[600] flex items-center justify-center p-3 sm:p-5 bg-slate-950/80 backdrop-blur-md select-none"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 12 }}
          transition={{ duration: 0.2 }}
          onClick={(e) => e.stopPropagation()}
          className={`rounded-[30px] bg-[#070d1b]/95 backdrop-blur-2xl border border-white/15 shadow-[0_30px_90px_rgba(0,0,0,0.85)] overflow-hidden flex flex-col transition-all ${
            theaterFullscreen
              ? 'w-[98vw] h-[95vh]'
              : 'w-full max-w-6xl max-h-[92vh]'
          }`}
        >
          {/* Top Broadcast Matrix Console Header */}
          <div className="px-5 py-3.5 bg-slate-950/90 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-red-600 to-rose-700 text-white flex items-center justify-center shadow-lg shadow-red-600/25 shrink-0">
                <Camera className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2 py-0.5 rounded-md lal-plate-badge font-mono font-black text-xs">
                    {titlePlate}
                  </span>
                  <h2 className="text-sm sm:text-base font-display font-extrabold text-white truncate">
                    4-CH Live MDVR Security Matrix
                  </h2>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-extrabold ${
                      systemMode === 'real_hardware'
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                        : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                    }`}
                  >
                    {systemMode === 'real_hardware'
                      ? 'REAL MDVR STREAM'
                      : 'DEMO SIMULATED HUD'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 truncate mt-0.5">
                  {subtitleCode}
                </p>
              </div>
            </div>

            {/* Center Matrix Layout & Channel Switcher */}
            <div className="flex flex-wrap items-center gap-1.5">
              {/* Quick Coach Switcher */}
              {activeFleet.length > 0 && (
                <select
                  aria-label="Switch active CCTV coach"
                  value={cctvModalVehicleId}
                  onChange={(e) => setCctvModalVehicleId(e.target.value)}
                  className="bg-slate-900 text-slate-200 border border-white/15 rounded-xl px-2.5 py-1.5 text-xs font-mono font-bold focus:outline-none"
                >
                  {activeFleet.slice(0, 30).map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.numberPlate} ({b.speedKmh} km/h)
                    </option>
                  ))}
                </select>
              )}

              {/* Layout Pills: 2x2 Quad | 1+3 Cinema | CH 1..4 */}
              <div className="flex items-center gap-1 bg-slate-900 p-1 rounded-xl border border-white/10">
                <button
                  type="button"
                  onClick={() => setLayoutMode('quad')}
                  title="2×2 Quad Split Matrix"
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-display font-bold flex items-center gap-1 transition-all ${
                    layoutMode === 'quad'
                      ? 'bg-red-600 text-white shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>2×2</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLayoutMode('cinema')}
                  title="1+3 Primary Cinema Focus"
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-display font-bold flex items-center gap-1 transition-all ${
                    layoutMode === 'cinema'
                      ? 'bg-red-600 text-white shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Columns className="w-3.5 h-3.5" />
                  <span>1+3</span>
                </button>
                {([1, 2, 3, 4] as const).map((chNum) => (
                  <button
                    key={chNum}
                    type="button"
                    onClick={() => {
                      setFocusedCh(chNum);
                      setLayoutMode('single');
                    }}
                    className={`px-2 py-1 rounded-lg text-[11px] font-mono font-bold transition-all ${
                      layoutMode === 'single' && focusedCh === chNum
                        ? 'bg-red-600 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    CH{chNum}
                  </button>
                ))}
              </div>

              {/* IR Night-Vision Filter Toggle */}
              <button
                type="button"
                onClick={() => setNightVision((v) => !v)}
                title="Toggle Infrared Low-Light Night Vision"
                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-display font-bold border flex items-center gap-1 transition-all ${
                  nightVision
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/50 shadow-[0_0_16px_rgba(16,185,129,0.25)]'
                    : 'bg-slate-900 text-slate-300 border-white/10 hover:text-white'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">IR Night</span>
              </button>

              {/* Theater Expand */}
              <button
                type="button"
                onClick={() => setTheaterFullscreen((v) => !v)}
                title="Toggle Theater Fullscreen"
                className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 border border-white/10"
              >
                {theaterFullscreen ? (
                  <Minimize2 className="w-4 h-4" />
                ) : (
                  <Maximize2 className="w-4 h-4" />
                )}
              </button>

              {/* Close Button */}
              <button
                type="button"
                onClick={() => setCctvModalVehicleId(null)}
                aria-label="Close CCTV Monitor"
                className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-display font-bold flex items-center gap-1 shadow-md"
              >
                <X className="w-4 h-4" />
                <span className="hidden sm:inline">Close</span>
              </button>
            </div>
          </div>

          {/* Camera Matrix Viewport */}
          <div
            className={`p-3.5 flex-1 overflow-y-auto grid gap-3 ${
              layoutMode === 'single'
                ? 'grid-cols-1'
                : layoutMode === 'cinema'
                  ? 'grid-cols-1 lg:grid-cols-3 lg:grid-rows-3'
                  : 'grid-cols-1 md:grid-cols-2'
            }`}
          >
            {orderedChannels.map((ch) => (
              <CctvChannelTile
                key={`${cctvModalVehicleId}-ch-${ch.channelNumber}`}
                vehicleId={cctvModalVehicleId}
                plate={titlePlate}
                busTelemetry={activeBus}
                systemMode={systemMode}
                channelConfig={ch}
                nightVision={nightVision}
                isPrimaryFocus={ch.channelNumber === focusedCh}
                layoutMode={layoutMode}
                slstStamp={slstStamp}
                onPromoteOrToggleSingle={() => {
                  if (layoutMode === 'cinema' && focusedCh !== ch.channelNumber) {
                    setFocusedCh(ch.channelNumber);
                  } else if (layoutMode === 'single') {
                    setLayoutMode('quad');
                  } else {
                    setFocusedCh(ch.channelNumber);
                    setLayoutMode('single');
                  }
                }}
              />
            ))}
          </div>

          {/* Bottom Live Coach Telemetry & PDPA Security Audit Strip */}
          <div className="px-5 py-2.5 bg-slate-950/95 border-t border-white/10 flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-400">
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5 text-emerald-400 font-mono font-bold">
                <ShieldCheck className="w-3.5 h-3.5" />
                HMAC-SHA256 Signed · Sri Lanka PDPA Audited
              </span>
              {activeBus && (
                <>
                  <span className="inline-flex items-center gap-1 text-slate-300 font-mono tabular-nums">
                    <Gauge className="w-3.5 h-3.5 text-red-400" />
                    {activeBus.speedKmh} km/h
                  </span>
                  <span className="hidden md:inline-flex items-center gap-1 text-slate-300 truncate max-w-[260px]">
                    <MapPin className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    {activeBus.currentTown}
                  </span>
                </>
              )}
            </div>

            <div className="flex items-center gap-2">
              <span className="hidden sm:inline-flex items-center gap-1 font-mono text-[10.5px] text-slate-400">
                <Radio className="w-3 h-3 text-emerald-400 animate-pulse" />
                SSD RING BUFFER OK
              </span>
              <button
                type="button"
                onClick={() => {
                  const id = cctvModalVehicleId;
                  setCctvModalVehicleId(null);
                  openStreetViewForBus(id);
                }}
                className="px-3 py-1 rounded-xl bg-amber-500/15 hover:bg-amber-500 text-amber-300 hover:text-slate-950 font-display font-extrabold text-[11px] inline-flex items-center gap-1.5 transition-colors border border-amber-400/30"
              >
                <Globe2 className="w-3.5 h-3.5" />
                <span>Switch to Google Street View</span>
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
