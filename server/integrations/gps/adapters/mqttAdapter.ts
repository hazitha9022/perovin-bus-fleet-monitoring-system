import fs from 'node:fs';
import mqtt, { type MqttClient, type IClientOptions } from 'mqtt';
import type { AdapterHealthStatus } from '../../../../src/types/hardware';
import type { RealTelemetryProcessor } from '../telemetryProcessor';
import type { IGpsTransportAdapter } from '../types';

export class MqttGpsAdapter implements IGpsTransportAdapter {
  public readonly id = 'mqtt_json' as const;
  public readonly name = 'MQTT / MQTT over TLS Adapter';
  public readonly transport = 'MQTT / MQTTS Subscriber';

  private client: MqttClient | null = null;
  private status: AdapterHealthStatus['status'] = 'unconfigured';
  private details = 'Set MQTT_BROKER_URL in .env to enable MQTT/TLS ingestion.';
  private packetsProcessed = 0;
  private lastActivityAt: number | null = null;
  private processor: RealTelemetryProcessor;

  constructor(processor: RealTelemetryProcessor) {
    this.processor = processor;
  }

  public start(): void {
    const brokerUrl = process.env.MQTT_BROKER_URL?.trim();
    if (!brokerUrl) {
      this.status = 'unconfigured';
      this.details = 'MQTT_BROKER_URL not configured (idle until broker configured).';
      return;
    }

    const topicPattern =
      process.env.MQTT_TOPIC_PATTERN?.trim() || 'perovin/fleet/+/gps';

    const options: IClientOptions = {
      clientId: `perovin-backend-${Math.random().toString(16).slice(2, 8)}`,
      username: process.env.MQTT_USERNAME || undefined,
      password: process.env.MQTT_PASSWORD || undefined,
      reconnectPeriod: 5000,
      connectTimeout: 10_000,
      rejectUnauthorized: process.env.MQTT_TLS_INSECURE !== 'true',
    };

    if (process.env.MQTT_TLS_CA_PATH && fs.existsSync(process.env.MQTT_TLS_CA_PATH)) {
      options.ca = fs.readFileSync(process.env.MQTT_TLS_CA_PATH);
    }
    if (
      process.env.MQTT_TLS_CERT_PATH &&
      fs.existsSync(process.env.MQTT_TLS_CERT_PATH)
    ) {
      options.cert = fs.readFileSync(process.env.MQTT_TLS_CERT_PATH);
    }
    if (process.env.MQTT_TLS_KEY_PATH && fs.existsSync(process.env.MQTT_TLS_KEY_PATH)) {
      options.key = fs.readFileSync(process.env.MQTT_TLS_KEY_PATH);
    }

    this.client = mqtt.connect(brokerUrl, options);
    this.client.on('connect', () => {
      this.status = 'active';
      this.details = `Connected to ${brokerUrl} · Topic: ${topicPattern}`;
      this.client?.subscribe(topicPattern, { qos: 1 }, (err) => {
        if (err) {
          this.status = 'error';
          this.details = `MQTT subscribe failed: ${err.message}`;
        }
      });
    });

    this.client.on('reconnect', () => {
      this.status = 'disconnected';
      this.details = `Reconnecting to MQTT broker ${brokerUrl}...`;
    });

    this.client.on('error', (err) => {
      this.status = 'error';
      this.details = `MQTT error: ${err.message}`;
    });

    this.client.on('message', (topic, messageBuf) => {
      this.handleMqttMessage(topic, messageBuf.toString('utf8'));
    });
  }

  public handleMqttMessage(topic: string, payloadUtf8: string): void {
    try {
      const parsed = JSON.parse(payloadUtf8) as Record<string, unknown>;
      const topicParts = topic.split('/');
      const topicImei = topicParts.length >= 3 ? topicParts[topicParts.length - 2] : '';

      const res = this.processor.ingest(
        {
          imei: String(parsed.imei ?? parsed.deviceId ?? topicImei),
          lat: Number(parsed.lat ?? parsed.latitude),
          lng: Number(parsed.lng ?? parsed.lon ?? parsed.longitude),
          speedKmh: Number(parsed.speedKmh ?? parsed.speed ?? 0),
          heading: Number(parsed.heading ?? parsed.course ?? 0),
          gpsTimestamp: Number(parsed.gpsTimestamp ?? parsed.timestamp ?? Date.now()),
          serverTimestamp: Date.now(),
          signalQuality:
            (parsed.signalQuality as
              | 'excellent'
              | 'good'
              | 'fair'
              | 'weak'
              | 'none') || 'good',
          satellites: Number(parsed.satellites ?? 8),
          accuracyMeters:
            typeof parsed.accuracyMeters === 'number'
              ? parsed.accuracyMeters
              : null,
          ignitionStatus: Boolean(parsed.ignition ?? parsed.acc ?? false),
          fixValid: parsed.fixValid !== false,
          protocol: 'mqtt_json',
          presentedSecret: String(parsed.secret ?? parsed.authKey ?? ''),
        },
        { requireSecret: process.env.MQTT_REQUIRE_PAYLOAD_SECRET !== 'false' }
      );

      this.lastActivityAt = Date.now();
      if (res.accepted) {
        this.packetsProcessed += 1;
      }
    } catch {
      this.lastActivityAt = Date.now();
    }
  }

  public stop(): void {
    this.client?.end(true);
    this.client = null;
    if (this.status === 'active') this.status = 'disconnected';
  }

  public getStatus(): AdapterHealthStatus {
    return {
      id: this.id,
      name: this.name,
      transport: this.transport,
      status: this.status,
      details: this.details,
      packetsProcessed: this.packetsProcessed,
      lastActivityAt: this.lastActivityAt,
    };
  }
}
