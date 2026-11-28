import type { AdapterHealthStatus } from '../../../../src/types/hardware';
import {
  realTelemetryProcessor,
  type RealTelemetryProcessor,
} from '../telemetryProcessor';
import { HttpGpsWebhookAdapter } from './httpAdapter';
import { WifiUdpGpsAdapter } from './wifiUdpAdapter';
import { MqttGpsAdapter } from './mqttAdapter';
import { TcpGpsGatewayAdapter } from './tcpAdapter';

export class GpsAdapterManager {
  public readonly httpAdapter: HttpGpsWebhookAdapter;
  public readonly wifiUdpAdapter: WifiUdpGpsAdapter;
  public readonly mqttAdapter: MqttGpsAdapter;
  public readonly tcpAdapter: TcpGpsGatewayAdapter;
  private started = false;

  constructor(processor: RealTelemetryProcessor = realTelemetryProcessor) {
    this.httpAdapter = new HttpGpsWebhookAdapter(processor);
    this.wifiUdpAdapter = new WifiUdpGpsAdapter(processor);
    this.mqttAdapter = new MqttGpsAdapter(processor);
    this.tcpAdapter = new TcpGpsGatewayAdapter(processor);
  }

  public startAll(): void {
    if (this.started) return;
    this.started = true;
    this.httpAdapter.start();
    this.wifiUdpAdapter.start();
    this.mqttAdapter.start();
    this.tcpAdapter.start();
  }

  public stopAll(): void {
    this.httpAdapter.stop();
    this.wifiUdpAdapter.stop();
    this.mqttAdapter.stop();
    this.tcpAdapter.stop();
    this.started = false;
  }

  public getAllStatuses(): AdapterHealthStatus[] {
    return [
      this.httpAdapter.getStatus(),
      this.wifiUdpAdapter.getStatus(),
      this.mqttAdapter.getStatus(),
      this.tcpAdapter.getStatus(),
    ];
  }
}

export const gpsAdapterManager = new GpsAdapterManager(realTelemetryProcessor);
