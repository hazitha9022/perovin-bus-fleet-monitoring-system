import net from 'node:net';
import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import type {
  AdapterHealthStatus,
  CctvQualityProfile,
  CctvStreamAuthorizationResponse,
} from '../../src/types/hardware';
import type { AuthUserPayload } from '../middleware/auth';
import { hardwareRepo, type HardwareRepository } from '../db/hardwareStore';
import {
  decryptSecret,
  signStreamToken,
  verifyStreamToken,
  type InternalMdvrDeviceRecord,
} from '../security/crypto';

interface ActiveViewingSession {
  sessionId: string;
  userId: string;
  userEmail: string;
  userRole: string;
  vehicleId: string;
  registrationNumber: string;
  mdvrId: string;
  channelNumber: 1 | 2 | 3 | 4;
  streamPath: string;
  startedAt: number;
  lastHeartbeatAt: number;
  expiresAt: number;
}

export class SecureMediaGatewayService {
  private repo: HardwareRepository;
  private sessions = new Map<string, ActiveViewingSession>();
  private cleanupTimer: ReturnType<typeof setInterval> | null = null;
  private lastProbeAt: number | null = null;
  private lastGatewayStatus: AdapterHealthStatus['status'] = 'unconfigured';
  private lastGatewayDetails =
    'Set MEDIA_GATEWAY_WEBRTC_URL / MEDIA_GATEWAY_API_URL to bridge MDVR RTSP streams to WebRTC/HLS.';

  constructor(repo: HardwareRepository = hardwareRepo) {
    this.repo = repo;
    this.cleanupTimer = setInterval(() => {
      this.cleanupExpiredSessions();
    }, 30_000);
    this.cleanupTimer.unref?.();
    this.refreshConfigStatus();
  }

  public dispose(): void {
    if (this.cleanupTimer) clearInterval(this.cleanupTimer);
  }

  private getGatewayUrls() {
    return {
      apiUrl: process.env.MEDIA_GATEWAY_API_URL?.trim().replace(/\/$/, '') || '',
      webrtcUrl:
        process.env.MEDIA_GATEWAY_WEBRTC_URL?.trim().replace(/\/$/, '') || '',
      hlsUrl: process.env.MEDIA_GATEWAY_HLS_URL?.trim().replace(/\/$/, '') || '',
    };
  }

  public refreshConfigStatus(): void {
    const { apiUrl, webrtcUrl, hlsUrl } = this.getGatewayUrls();
    if (!webrtcUrl && !hlsUrl && !apiUrl) {
      this.lastGatewayStatus = 'unconfigured';
      this.lastGatewayDetails =
        'Media gateway env vars unset (configure MediaMTX/go2rtc for live RTSP -> WebRTC/HLS).';
    } else {
      this.lastGatewayStatus = 'active';
      this.lastGatewayDetails = `Media Gateway active (${[
        webrtcUrl ? 'WebRTC WHEP' : null,
        hlsUrl ? 'HLS' : null,
        apiUrl ? 'Control API' : null,
      ]
        .filter(Boolean)
        .join(' + ')})`;
    }
  }

  public getAdapterStatus(): AdapterHealthStatus {
    this.refreshConfigStatus();
    return {
      id: 'media_gateway',
      name: 'Secure MDVR Media Gateway (WebRTC / HLS)',
      transport: 'MediaMTX / go2rtc Proxy (Tokenized Backend Relay)',
      status: this.lastGatewayStatus,
      details: this.lastGatewayDetails,
      packetsProcessed: this.sessions.size,
      lastActivityAt: this.lastProbeAt,
    };
  }

  private tcpProbeHost(host: string, port: number, timeoutMs = 2200): Promise<boolean> {
    return new Promise((resolve) => {
      if (!host || !port) {
        resolve(false);
        return;
      }
      const sock = new net.Socket();
      let settled = false;
      const done = (ok: boolean) => {
        if (settled) return;
        settled = true;
        sock.destroy();
        resolve(ok);
      };
      sock.setTimeout(timeoutMs);
      sock.once('connect', () => done(true));
      sock.once('timeout', () => done(false));
      sock.once('error', () => done(false));
      sock.connect(port, host);
    });
  }

  private buildBasicAuthHeader(mdvr: InternalMdvrDeviceRecord): string | null {
    if (!mdvr.encryptedCredentials) return null;
    const raw = decryptSecret(mdvr.encryptedCredentials);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as { username?: string; password?: string };
      if (!parsed.username && !parsed.password) return null;
      const token = Buffer.from(
        `${parsed.username || ''}:${parsed.password || ''}`
      ).toString('base64');
      return `Basic ${token}`;
    } catch {
      return null;
    }
  }

  /**
   * Probes real MDVR / Media Gateway availability for an exact bus camera channel.
   * Never fabricates a live stream when hardware or media gateway is offline.
   */
  public async testChannelConnectivity(
    mdvrId: string,
    channelNumber: 1 | 2 | 3 | 4
  ): Promise<{
    reachable: boolean;
    latencyMs: number;
    status: 'live' | 'offline' | 'error';
    details: string;
  }> {
    const start = Date.now();
    this.lastProbeAt = start;
    const mdvr = this.repo.getInternalMdvrById(mdvrId);
    if (!mdvr) {
      return {
        reachable: false,
        latencyMs: 0,
        status: 'error',
        details: 'MDVR device record not found.',
      };
    }
    const ch = mdvr.channels.find((c) => c.channelNumber === channelNumber);
    if (!ch || !ch.enabled) {
      this.repo.updateChannelStatus(mdvr.id, channelNumber, 'offline', 'Channel disabled');
      return {
        reachable: false,
        latencyMs: Date.now() - start,
        status: 'offline',
        details: `Channel ${channelNumber} is disabled or unconfigured.`,
      };
    }

    const { apiUrl, webrtcUrl, hlsUrl } = this.getGatewayUrls();

    // 1. Check Media Gateway Control API if configured (e.g. MediaMTX v3 /v3/paths/get/:name)
    if (apiUrl) {
      try {
        const res = await fetch(
          `${apiUrl}/v3/paths/get/${encodeURIComponent(ch.streamPath)}`,
          { signal: AbortSignal.timeout(2500) }
        );
        const latencyMs = Date.now() - start;
        if (res.ok) {
          const json = (await res.json()) as { ready?: boolean };
          if (json.ready) {
            this.repo.updateMdvrStatus(mdvr.id, 'connected', null);
            this.repo.updateChannelStatus(mdvr.id, channelNumber, 'live', null);
            this.repo.recordHealthLog({
              deviceType: 'cctv_channel',
              deviceId: `${mdvr.mdvrDeviceId}:ch${channelNumber}`,
              vehicleId: mdvr.assignedVehicleId,
              status: 'live',
              latencyMs,
              details: 'Media Gateway confirmed active video stream.',
            });
            return {
              reachable: true,
              latencyMs,
              status: 'live',
              details: `Media Gateway reports stream "${ch.streamPath}" READY (${latencyMs}ms).`,
            };
          }
          const msg = `Stream path "${ch.streamPath}" exists on Media Gateway but source camera is NOT publishing.`;
          this.repo.updateChannelStatus(mdvr.id, channelNumber, 'offline', msg);
          return { reachable: false, latencyMs, status: 'offline', details: msg };
        }
        const msg = `Media Gateway returned HTTP ${res.status} for path "${ch.streamPath}".`;
        this.repo.updateChannelStatus(mdvr.id, channelNumber, 'offline', msg);
        return { reachable: false, latencyMs, status: 'offline', details: msg };
      } catch (err) {
        const latencyMs = Date.now() - start;
        const msg = `Media Gateway API unreachable (${(err as Error).message}).`;
        this.repo.updateMdvrStatus(mdvr.id, 'disconnected', msg);
        this.repo.updateChannelStatus(mdvr.id, channelNumber, 'offline', msg);
        return { reachable: false, latencyMs, status: 'offline', details: msg };
      }
    }

    // 2. Fallback: direct WebRTC/HLS HTTP OPTIONS probe if configured on MDVR or Gateway
    if (webrtcUrl || hlsUrl || mdvr.apiBaseUrl) {
      const targetUrl = webrtcUrl
        ? `${webrtcUrl}/${ch.streamPath}/whep`
        : hlsUrl
          ? `${hlsUrl}/${ch.streamPath}/index.m3u8`
          : `${mdvr.apiBaseUrl.replace(/\/$/, '')}/${ch.streamPath}`;
      try {
        const headers: Record<string, string> = {};
        const auth = this.buildBasicAuthHeader(mdvr);
        if (auth) headers.Authorization = auth;
        const probeRes = await fetch(targetUrl, {
          method: webrtcUrl ? 'OPTIONS' : 'HEAD',
          headers,
          signal: AbortSignal.timeout(2500),
        });
        const latencyMs = Date.now() - start;
        if (probeRes.ok || probeRes.status === 204 || probeRes.status === 405) {
          this.repo.updateMdvrStatus(mdvr.id, 'connected', null);
          this.repo.updateChannelStatus(mdvr.id, channelNumber, 'live', null);
          return {
            reachable: true,
            latencyMs,
            status: 'live',
            details: `Stream endpoint responded HTTP ${probeRes.status} (${latencyMs}ms).`,
          };
        }
        const msg = `Upstream endpoint returned HTTP ${probeRes.status}.`;
        this.repo.updateChannelStatus(mdvr.id, channelNumber, 'offline', msg);
        return { reachable: false, latencyMs, status: 'offline', details: msg };
      } catch (err) {
        const latencyMs = Date.now() - start;
        const msg = `Upstream stream unreachable (${(err as Error).message}).`;
        this.repo.updateChannelStatus(mdvr.id, channelNumber, 'offline', msg);
        return { reachable: false, latencyMs, status: 'offline', details: msg };
      }
    }

    // 3. Direct RTSP TCP port probe (only tests MDVR tunnel reachability; browser still requires Media Gateway)
    if (mdvr.privateHost) {
      const tcpOk = await this.tcpProbeHost(mdvr.privateHost, mdvr.rtspPort || 554);
      const latencyMs = Date.now() - start;
      if (tcpOk) {
        this.repo.updateMdvrStatus(mdvr.id, 'connected', null);
        const msg =
          'MDVR RTSP TCP port is reachable, but MEDIA_GATEWAY_WEBRTC_URL/MEDIA_GATEWAY_HLS_URL is not configured to relay RTSP to browsers.';
        this.repo.updateChannelStatus(mdvr.id, channelNumber, 'error', msg);
        return { reachable: false, latencyMs, status: 'error', details: msg };
      }
      const msg = `MDVR ${mdvr.privateHost}:${mdvr.rtspPort || 554} unreachable.`;
      this.repo.updateMdvrStatus(mdvr.id, 'disconnected', msg);
      this.repo.updateChannelStatus(mdvr.id, channelNumber, 'offline', msg);
      return { reachable: false, latencyMs, status: 'offline', details: msg };
    }

    const msg =
      'MDVR host/tunnel & Media Gateway are not connected yet (CAMERA OFFLINE).';
    this.repo.updateMdvrStatus(mdvr.id, 'disconnected', msg);
    this.repo.updateChannelStatus(mdvr.id, channelNumber, 'offline', msg);
    return {
      reachable: false,
      latencyMs: Date.now() - start,
      status: 'offline',
      details: msg,
    };
  }

  public async authorizeChannelStream(params: {
    vehicleId: string;
    channelNumber: 1 | 2 | 3 | 4;
    quality: CctvQualityProfile;
    user: AuthUserPayload;
    ipAddress: string;
  }): Promise<CctvStreamAuthorizationResponse> {
    const mode = this.repo.getMode();
    const vehicle = this.repo.getVehicle(params.vehicleId);
    const channelIdx = params.channelNumber;

    // Never mix Demo previews with real hardware cameras
    if (mode === 'demo') {
      this.repo.recordCctvAccessLog({
        userId: params.user.id,
        userEmail: params.user.email,
        userRole: params.user.role,
        vehicleId: params.vehicleId,
        registrationNumber: vehicle?.registrationNumber || params.vehicleId,
        channelNumber: channelIdx,
        action: 'VIEW_START',
        ipAddress: params.ipAddress,
        tokenJti: null,
      });
      return {
        mode: 'demo',
        authorized: true,
        vehicleId: params.vehicleId,
        channelNumber: channelIdx,
        channelLabel: `Camera 0${channelIdx}`,
        status: 'offline',
        isDemoPreview: true,
        streamType: 'demo_canvas',
        reason:
          'DEMO MODE ACTIVE — Simulated diagnostic camera preview (not a physical live feed).',
      };
    }

    if (!vehicle) {
      this.repo.recordCctvAccessLog({
        userId: params.user.id,
        userEmail: params.user.email,
        userRole: params.user.role,
        vehicleId: params.vehicleId,
        registrationNumber: params.vehicleId,
        channelNumber: channelIdx,
        action: 'ACCESS_DENIED',
        ipAddress: params.ipAddress,
        tokenJti: null,
      });
      return {
        mode: 'real_hardware',
        authorized: false,
        vehicleId: params.vehicleId,
        channelNumber: channelIdx,
        channelLabel: `Camera 0${channelIdx}`,
        status: 'offline',
        isDemoPreview: false,
        streamType: 'unavailable',
        reason: 'Physical bus is not registered in Hardware Registry.',
      };
    }

    if (!vehicle.mdvrDeviceId) {
      return {
        mode: 'real_hardware',
        authorized: false,
        vehicleId: vehicle.id,
        channelNumber: channelIdx,
        channelLabel: `Camera 0${channelIdx}`,
        status: 'offline',
        isDemoPreview: false,
        streamType: 'unavailable',
        reason: `No 4-channel MDVR device assigned to ${vehicle.vehicleCode} (${vehicle.registrationNumber}).`,
      };
    }

    const mdvr = this.repo.getInternalMdvrById(vehicle.mdvrDeviceId);
    const ch = mdvr?.channels.find((c) => c.channelNumber === channelIdx);
    if (!mdvr || !ch || !ch.enabled) {
      return {
        mode: 'real_hardware',
        authorized: false,
        vehicleId: vehicle.id,
        channelNumber: channelIdx,
        channelLabel: ch?.label || `Camera 0${channelIdx}`,
        status: 'offline',
        isDemoPreview: false,
        streamType: 'unavailable',
        reason: ch?.enabled === false ? 'Camera channel disabled by admin.' : 'MDVR channel configuration missing.',
      };
    }

    // Verify upstream Media Gateway / stream health truthfully before minting session token
    const probe = await this.testChannelConnectivity(mdvr.id, channelIdx);
    if (!probe.reachable) {
      this.repo.recordCctvAccessLog({
        userId: params.user.id,
        userEmail: params.user.email,
        userRole: params.user.role,
        vehicleId: vehicle.id,
        registrationNumber: vehicle.registrationNumber,
        channelNumber: channelIdx,
        action: 'TEST_PROBE',
        ipAddress: params.ipAddress,
        tokenJti: null,
      });
      return {
        mode: 'real_hardware',
        authorized: false,
        vehicleId: vehicle.id,
        channelNumber: channelIdx,
        channelLabel: ch.label,
        status: probe.status,
        isDemoPreview: false,
        streamType: 'unavailable',
        reason: probe.details,
      };
    }

    const selectedPath =
      params.quality === 'sub' && ch.subStreamPath ? ch.subStreamPath : ch.streamPath;
    const sessionId = `cctv-sess-${crypto.randomUUID().slice(0, 10)}`;
    const { token, jti, expiresAt } = signStreamToken(
      {
        sessionId,
        userId: params.user.id,
        userEmail: params.user.email,
        vehicleId: vehicle.id,
        mdvrId: mdvr.id,
        channelNumber: channelIdx,
        quality: params.quality,
      },
      90
    );

    this.sessions.set(sessionId, {
      sessionId,
      userId: params.user.id,
      userEmail: params.user.email,
      userRole: params.user.role,
      vehicleId: vehicle.id,
      registrationNumber: vehicle.registrationNumber,
      mdvrId: mdvr.id,
      channelNumber: channelIdx,
      streamPath: selectedPath,
      startedAt: Date.now(),
      lastHeartbeatAt: Date.now(),
      expiresAt,
    });
    this.repo.incrementActiveStream(vehicle.id, channelIdx);
    this.repo.recordCctvAccessLog({
      userId: params.user.id,
      userEmail: params.user.email,
      userRole: params.user.role,
      vehicleId: vehicle.id,
      registrationNumber: vehicle.registrationNumber,
      channelNumber: channelIdx,
      action: 'VIEW_START',
      ipAddress: params.ipAddress,
      tokenJti: jti,
    });

    const { webrtcUrl, hlsUrl } = this.getGatewayUrls();
    return {
      mode: 'real_hardware',
      authorized: true,
      vehicleId: vehicle.id,
      channelNumber: channelIdx,
      channelLabel: ch.label,
      status: 'live',
      isDemoPreview: false,
      streamType: webrtcUrl ? 'webrtc_whep' : 'hls',
      webrtcWhepProxyUrl: webrtcUrl
        ? `/api/hardware/cctv/proxy/${encodeURIComponent(token)}/whep`
        : undefined,
      hlsProxyUrl: hlsUrl
        ? `/api/hardware/cctv/proxy/${encodeURIComponent(token)}/hls/index.m3u8`
        : undefined,
      sessionId,
      expiresAt,
    };
  }

  public stopSession(sessionId: string, ipAddress: string): void {
    const sess = this.sessions.get(sessionId);
    if (!sess) return;
    this.sessions.delete(sessionId);
    this.repo.decrementActiveStream(sess.vehicleId, sess.channelNumber);
    this.repo.recordCctvAccessLog({
      userId: sess.userId,
      userEmail: sess.userEmail,
      userRole: sess.userRole,
      vehicleId: sess.vehicleId,
      registrationNumber: sess.registrationNumber,
      channelNumber: sess.channelNumber,
      action: 'VIEW_END',
      ipAddress,
      tokenJti: null,
    });
  }

  public cleanupExpiredSessions(): void {
    const now = Date.now();
    for (const [sid, sess] of this.sessions.entries()) {
      if (now - sess.lastHeartbeatAt > 120_000 || now > sess.expiresAt + 60_000) {
        this.stopSession(sid, 'system-gc');
      }
    }
  }

  /**
   * Relays WebRTC WHEP SDP signaling safely from browser -> Media Gateway without exposing upstream secrets.
   */
  public async proxyWhepSignaling(req: Request, res: Response): Promise<void> {
    const rawToken = Array.isArray(req.params.token)
      ? req.params.token[0]
      : req.params.token;
    const payload = verifyStreamToken(rawToken || '');
    if (!payload) {
      res.status(401).json({ error: 'Stream token invalid or expired.' });
      return;
    }
    const sess = this.sessions.get(payload.sessionId);
    if (!sess) {
      res.status(403).json({ error: 'Viewing session closed.' });
      return;
    }
    sess.lastHeartbeatAt = Date.now();

    const { webrtcUrl } = this.getGatewayUrls();
    if (!webrtcUrl) {
      res.status(503).json({ error: 'WebRTC media gateway URL not configured.' });
      return;
    }

    try {
      const mdvr = this.repo.getInternalMdvrById(payload.mdvrId);
      const headers: Record<string, string> = {
        'Content-Type': req.headers['content-type'] || 'application/sdp',
      };
      const auth = mdvr ? this.buildBasicAuthHeader(mdvr) : null;
      if (auth) headers.Authorization = auth;

      const sdpOffer =
        typeof req.body === 'string'
          ? req.body
          : Buffer.isBuffer(req.body)
            ? req.body.toString('utf8')
            : '';

      const upstream = await fetch(`${webrtcUrl}/${sess.streamPath}/whep`, {
        method: 'POST',
        headers,
        body: sdpOffer,
        signal: AbortSignal.timeout(6000),
      });

      const answerText = await upstream.text();
      res.status(upstream.status);
      const ct = upstream.headers.get('content-type');
      if (ct) res.setHeader('Content-Type', ct);
      res.send(answerText);
    } catch (err) {
      res.status(502).json({
        error: `Media gateway WHEP relay error: ${(err as Error).message}`,
      });
    }
  }

  /**
   * Relays HLS playlists/segments safely through token-verified Express route.
   */
  public async proxyHlsResource(req: Request, res: Response): Promise<void> {
    const rawToken = Array.isArray(req.params.token)
      ? req.params.token[0]
      : req.params.token;
    const payload = verifyStreamToken(rawToken || '');
    if (!payload) {
      res.status(401).json({ error: 'Stream token invalid or expired.' });
      return;
    }
    const sess = this.sessions.get(payload.sessionId);
    if (!sess) {
      res.status(403).json({ error: 'Viewing session closed.' });
      return;
    }
    sess.lastHeartbeatAt = Date.now();

    const { hlsUrl } = this.getGatewayUrls();
    if (!hlsUrl) {
      res.status(503).json({ error: 'HLS media gateway URL not configured.' });
      return;
    }

    const rawRes = (req.params as Record<string, string | string[]>)[0];
    const resource = ((Array.isArray(rawRes) ? rawRes.join('/') : rawRes) || 'index.m3u8').replace(/^\/+/, '');
    if (resource.includes('..')) {
      res.status(400).json({ error: 'Invalid HLS path.' });
      return;
    }

    try {
      const mdvr = this.repo.getInternalMdvrById(payload.mdvrId);
      const headers: Record<string, string> = {};
      const auth = mdvr ? this.buildBasicAuthHeader(mdvr) : null;
      if (auth) headers.Authorization = auth;

      const upstream = await fetch(`${hlsUrl}/${sess.streamPath}/${resource}`, {
        headers,
        signal: AbortSignal.timeout(6000),
      });
      res.status(upstream.status);
      const ct = upstream.headers.get('content-type');
      if (ct) res.setHeader('Content-Type', ct);
      const buf = Buffer.from(await upstream.arrayBuffer());
      res.send(buf);
    } catch (err) {
      res.status(502).json({
        error: `Media gateway HLS relay error: ${(err as Error).message}`,
      });
    }
  }
}

export const mediaGatewayService = new SecureMediaGatewayService(hardwareRepo);
