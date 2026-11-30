#include <Arduino.h>
#include <WiFi.h>
#include <WiFiClient.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <WebServer.h>
#include <Preferences.h>
#include <cstring>
#include <cstdio>
#include <cstdlib>

// ============================================================================
// BusTracker ESP32-C3 Universal Fleet Firmware (v4.3 - Zero-Touch Plug & Claim)
// ============================================================================
// Flash this EXACT sketch to all 100 ESP32-C3 trackers without changing IDs.
// Each board generates its own unique ID from its eFuse MAC (ESP32-XXXXXXXXXXXX),
// auto-registers with BusTracker using FLEET_PROVISION_KEY, saves its unique
// per-device pk_dev_... secret to NVS flash, and pushes live GPS + UBX accuracy.
//
// Local Field Dashboard + Wi-Fi Setup Portal:
//   Connect to Wi-Fi AP: BusTracker-C3-<last4> (Password: BusTrack2026)
//   Dashboard: http://192.168.4.1/
//   Settings:  http://192.168.4.1/setup
// ============================================================================

// Default fleet settings (can also be changed per bus anytime at /setup)
constexpr char DEFAULT_STA_SSID[] = "REDMI";
constexpr char DEFAULT_STA_PASS[] = "12345678";
constexpr char DEFAULT_SERVER_URL[] = "http://104.64.219.100";
constexpr char DEFAULT_PROVISION_KEY[] = "perovin-fleet-provision-2026";
constexpr uint32_t DEFAULT_PUSH_INTERVAL_MS = 2000;
constexpr uint32_t NO_FIX_HEARTBEAT_MS = 15000;

constexpr char AP_PASSWORD[] = "BusTrack2026";
constexpr int GPS_RX = 4;  // Connect GPS TX to GPIO4.
constexpr int GPS_TX = 5;  // Connect GPS RX to GPIO5 (ESP GPIO5 sends commands to GPS RX).
constexpr uint32_t MAX_AGE_MS = 3500;

WebServer server(80);
Preferences prefs;

struct FleetConfig {
    String staSsid;
    String staPass;
    String serverBaseUrl;
    String provisionKey;
    String deviceKey;
    uint32_t pushIntervalMs = DEFAULT_PUSH_INTERVAL_MS;
};

FleetConfig cfg;
String deviceId;
String apSsid;
String boundVehicleCode = "";
String boundPlate = "";
String lastCloudStatus = "Booting";
int lastHttpCode = 0;
uint32_t lastPushMs = 0;
uint32_t lastProvisionAttemptMs = 0;
uint32_t lastWifiReconnectMs = 0;

struct Sentence {
    char text[128] = {};
    uint32_t receivedAt = 0;
};

Sentence rmc, gga;
bool haveFirstFix = false;
uint32_t firstFixMs = 0;
uint32_t lastSentenceMs = 0;
char buffer[128];
size_t length = 0;
bool collecting = false;

int hexDigit(char c) {
    if (c >= '0' && c <= '9') return c - '0';
    if (c >= 'A' && c <= 'F') return c - 'A' + 10;
    if (c >= 'a' && c <= 'f') return c - 'a' + 10;
    return -1;
}

// GSA/GSV arrive in groups after RMC. Publish each completed group atomically.
String incomingSky, completedSky;
uint32_t skyAt = 0;
uint32_t accuracyAt = 0;
uint32_t horizontalMm = 0;
bool accuracyValid = false;
char versionFrame[400] = {};
String identity;
unsigned long badChecksum = 0, epochCount = 0, lastEpochMs = 0, longestGap = 0, uartRxBytes = 0;
unsigned long recentPeriods[8] = {};
unsigned periodIndex = 0, periodCount = 0;
char epochTime[16] = {};

void noteEpoch() {
    const char* end = strchr(buffer + 7, ',');
    if (!end) return;
    size_t n = end - (buffer + 7);
    if (!n || n >= sizeof(epochTime)) return;
    if (strlen(epochTime) == n && memcmp(epochTime, buffer + 7, n) == 0) return;
    memcpy(epochTime, buffer + 7, n);
    epochTime[n] = 0;
    unsigned long now = millis();
    if (epochCount) {
        unsigned long gap = now - lastEpochMs;
        if (gap > longestGap) longestGap = gap;
        recentPeriods[periodIndex++ % 8] = gap;
        if (periodCount < 8) periodCount++;
    }
    lastEpochMs = now;
    epochCount++;
}

void saveIdentity(unsigned size) {
    identity = "";
    for (unsigned start = 0; start < size && start < sizeof(versionFrame);) {
        unsigned width = start == 30 ? 10 : 30;
        if (start == 0) identity += "Software: ";
        if (start == 30) identity += "Hardware: ";
        for (unsigned j = start; j < start + width && j < size && j < sizeof(versionFrame); ++j) {
            char c = versionFrame[j];
            if (!c) break;
            if (c >= 32 && c <= 126) identity += c;
        }
        identity += '\n';
        start += width;
    }
}

void completeSky() {
    completedSky = incomingSky;
    incomingSky = "";
    skyAt = millis();
}

// A receiver restart may restore its original baud. Scan only while NMEA is silent.
enum class RateStep { Idle, ReadPort, WaitLink, CheckRate };
RateStep rateStep = RateStep::Idle;
uint32_t gpsBaud = 9600, phaseAt = 0, baudAt = 0, startingEpoch = 0;
uint8_t requestedHz = 1, portConfig[20];
const char* rateStatus = "Ready";

void sendConfig(uint8_t id, const uint8_t* payload, uint8_t size) {
    uint8_t frame[28] = {0xb5, 0x62, 0x06, id, size, 0};
    memcpy(frame + 6, payload, size);
    uint8_t a = 0, b = 0;
    for (unsigned i = 2; i < 6u + size; ++i) { a += frame[i]; b += a; }
    frame[6 + size] = a;
    frame[7 + size] = b;
    Serial1.write(frame, size + 8);
}

void requestRate() {
    uint16_t ms = 1000 / requestedHz;
    uint8_t payload[] = {uint8_t(ms), uint8_t(ms >> 8), 1, 0, 1, 0};
    sendConfig(0x08, payload, sizeof(payload));
    startingEpoch = epochCount;
    phaseAt = millis();
    rateStep = RateStep::CheckRate;
    rateStatus = "Checking measured RMC rate...";
}

void pollPort() {
    const uint8_t uart1 = 1;
    rateStep = RateStep::ReadPort;
    phaseAt = millis();
    rateStatus = "Reading GPS UART settings...";
    sendConfig(0, &uart1, 1);
}

bool bootRatePending = true;

void beginRateChange(uint8_t hz) {
    requestedHz = hz;
    if (hz == 5 && gpsBaud == 9600) pollPort();
    else requestRate();
}

void startRate(uint8_t hz) {
    if (rateStep != RateStep::Idle || !epochCount || millis() - lastEpochMs > 2500) {
        server.send(409, "text/plain", "Wait for live RMC data and the current test to finish.");
        return;
    }
    bootRatePending = false;
    beginRateChange(hz);
    server.send(202, "text/plain", rateStatus);
}

void changePort() {
    uint32_t target = requestedHz == 5 ? 115200 : 9600;
    if (portConfig[0] != 1) return;
    for (unsigned i = 0; i < 4; ++i) portConfig[8 + i] = uint8_t(target >> (8 * i));
    sendConfig(0, portConfig, sizeof(portConfig));
    Serial1.flush();
    Serial1.updateBaudRate(target);
    gpsBaud = target;
    startingEpoch = epochCount;
    phaseAt = baudAt = millis();
    rateStep = RateStep::WaitLink;
    rateStatus = "Checking GPS link at new baud...";
}

void serviceRate() {
    uint32_t now = millis();
    if (rateStep == RateStep::WaitLink && epochCount - startingEpoch >= 2) {
        if (requestedHz == 5) requestRate();
        else { rateStep = RateStep::Idle; rateStatus = "1 Hz verified, UART at 9600"; }
    }
    if (rateStep == RateStep::CheckRate && epochCount - startingEpoch >= 9) {
        unsigned long span = 0;
        for (auto t : recentPeriods) span += t;
        float measured = span ? 8000.0f / span : 0;
        if (measured > requestedHz * 0.90f && measured < requestedHz * 1.10f) {
            if (requestedHz == 1 && gpsBaud != 9600) pollPort();
            else { rateStep = RateStep::Idle; rateStatus = requestedHz == 5 ? "5 Hz verified" : "1 Hz verified"; }
        }
    }
    if (rateStep != RateStep::Idle && millis() - phaseAt > 14000) {
        switch (rateStep) {
            case RateStep::ReadPort: rateStatus = "No UBX UART settings reply. Check receiver info and wiring below."; break;
            case RateStep::WaitLink: rateStatus = "Baud change unconfirmed: no fresh RMC stream at the requested baud."; break;
            case RateStep::CheckRate: rateStatus = "Requested rate unconfirmed. Check measured receiver output."; break;
            case RateStep::Idle: break;
        }
        rateStep = RateStep::Idle;
    }
    if (rateStep == RateStep::Idle && now - lastEpochMs > 4000 && now - baudAt > 4000) {
        gpsBaud = gpsBaud == 9600 ? 115200 : 9600;
        Serial1.updateBaudRate(gpsBaud);
        baudAt = now;
    }
}

// Read interleaved UBX frames, retaining only the fields needed from NAV-PVT.
bool readUbx(uint8_t byte) {
    static unsigned state = 0, index = 0, size = 0;
    static uint8_t cls, id, ckA, ckB, receivedA, fix, flags;
    static uint32_t estimate;
    if (state == 0) {
        if (byte != 0xb5) return false;
        state = 1;
        return true;
    }
    if (state == 1) {
        state = byte == 0x62 ? 2 : byte == 0xb5 ? 1 : 0;
        ckA = ckB = 0;
        return state != 0;
    }
    if (state <= 6) { ckA += byte; ckB += ckA; }
    switch (state) {
        case 2: cls = byte; state++; break;
        case 3: id = byte; state++; break;
        case 4: size = byte; state++; break;
        case 5:
            size |= unsigned(byte) << 8;
            index = 0; estimate = 0; fix = flags = 0;
            state = size > 2048 ? 0 : size ? 6 : 7;
            break;
        case 6:
            if (cls == 0x0a && id == 4 && index < sizeof(versionFrame)) versionFrame[index] = byte;
            if (cls == 6 && id == 0 && size == 20) portConfig[index] = byte;
            if (index == 20) fix = byte;
            if (index == 21) flags = byte;
            if (index >= 40 && index <= 43) estimate |= uint32_t(byte) << (8 * (index - 40));
            if (++index == size) state = 7;
            break;
        case 7: receivedA = byte; state++; break;
        case 8:
            if (rateStep == RateStep::ReadPort && cls == 6 && id == 0 && size == 20 && receivedA == ckA && byte == ckB) changePort();
            if (cls == 0x0a && id == 4 && size >= 40 && receivedA == ckA && byte == ckB) saveIdentity(size);
            if (cls == 1 && id == 7 && size == 92 && receivedA == ckA && byte == ckB) {
                accuracyValid = (flags & 1) && fix >= 2 && fix <= 4;
                horizontalMm = estimate;
                accuracyAt = millis();
            }
            state = 0;
            break;
    }
    return true;
}

void storeSentence() {
    buffer[length] = 0;
    if (length < 10 || buffer[6] != ',') return;
    const size_t star = length - 3;
    if (buffer[star] != '*') return;
    int high = hexDigit(buffer[star + 1]), low = hexDigit(buffer[star + 2]);
    if (high < 0 || low < 0) return;
    uint8_t checksum = 0;
    for (size_t i = 1; i < star; ++i) checksum ^= buffer[i];
    if (checksum != high * 16 + low) { ++badChecksum; return; }

    if (strncmp(buffer + 3, "GSA", 3) == 0 || strncmp(buffer + 3, "GSV", 3) == 0) {
        if (incomingSky.length() + length + 1 < 6144) { incomingSky += buffer; incomingSky += '\n'; }
        return;
    }
    if (strncmp(buffer + 3, "RMC", 3) == 0) { noteEpoch(); completeSky(); }
    Sentence* target;
    if (strncmp(buffer + 3, "RMC", 3) == 0) target = &rmc;
    else if (strncmp(buffer + 3, "GGA", 3) == 0) target = &gga;
    else return;
    memcpy(target->text, buffer, length + 1);
    target->receivedAt = millis();
    lastSentenceMs = target->receivedAt;
    if (!haveFirstFix && target == &rmc) {
        const char* status = strchr(buffer + 7, ',');
        if (status && strncmp(status, ",A,", 3) == 0) {
            haveFirstFix = true;
            firstFixMs = target->receivedAt;
        }
    }
}

void readGps() {
    while (Serial1.available()) {
        uint8_t byte = Serial1.read();
        ++uartRxBytes;
        if (!collecting && readUbx(byte)) continue;
        char c = static_cast<char>(byte);
        if (c == '$') {
            length = 0;
            collecting = true;
        }
        if (!collecting || c == '\r') continue;
        if (c == '\n') {
            storeSentence();
            collecting = false;
        } else if (length < sizeof(buffer) - 1) {
            buffer[length++] = c;
        } else {
            collecting = false;
        }
    }
}

// ============================================================================
// Helpers: Device ID, Config Persistence, NMEA Telemetry Extraction & HTTP
// ============================================================================

String buildChipDeviceId() {
    uint64_t mac = ESP.getEfuseMac();
    char idBuf[24];
    snprintf(idBuf, sizeof(idBuf), "ESP32-%04X%08X",
             static_cast<unsigned>((mac >> 32) & 0xFFFF),
             static_cast<unsigned>(mac & 0xFFFFFFFF));
    return String(idBuf);
}

String normalizeBaseUrl(String url) {
    url.trim();
    while (url.endsWith("/")) url.remove(url.length() - 1);
    return url;
}

String jsonEscape(const String& s) {
    String out;
    out.reserve(s.length() + 4);
    for (size_t i = 0; i < s.length(); ++i) {
        char c = s[i];
        if (c == '\\' || c == '"') out += '\\';
        if (static_cast<uint8_t>(c) >= 32) out += c;
    }
    return out;
}

String htmlEscape(const String& s) {
    String out;
    out.reserve(s.length() + 8);
    for (size_t i = 0; i < s.length(); ++i) {
        char c = s[i];
        if (c == '&') out += "&amp;";
        else if (c == '<') out += "&lt;";
        else if (c == '>') out += "&gt;";
        else if (c == '"') out += "&quot;";
        else out += c;
    }
    return out;
}

String extractJsonString(const String& json, const char* key) {
    String pattern = String("\"") + key + "\"";
    int keyIdx = json.indexOf(pattern);
    if (keyIdx < 0) return "";
    int colonIdx = json.indexOf(':', keyIdx + pattern.length());
    if (colonIdx < 0) return "";
    int valStart = colonIdx + 1;
    while (valStart < static_cast<int>(json.length()) &&
           (json[valStart] == ' ' || json[valStart] == '\t')) {
        valStart++;
    }
    if (valStart >= static_cast<int>(json.length()) || json[valStart] != '"') {
        return "";
    }
    int valEnd = valStart + 1;
    while (valEnd < static_cast<int>(json.length())) {
        if (json[valEnd] == '"' && json[valEnd - 1] != '\\') break;
        valEnd++;
    }
    if (valEnd >= static_cast<int>(json.length())) return "";
    return json.substring(valStart + 1, valEnd);
}

void loadConfig() {
    prefs.begin("bustrack", true);
    cfg.staSsid = prefs.getString("ssid", DEFAULT_STA_SSID);
    cfg.staPass = prefs.getString("pass", DEFAULT_STA_PASS);
    cfg.serverBaseUrl = normalizeBaseUrl(prefs.getString("server", DEFAULT_SERVER_URL));
    cfg.provisionKey = prefs.getString("provKey", DEFAULT_PROVISION_KEY);
    cfg.deviceKey = prefs.getString("devKey", "");
    cfg.pushIntervalMs = prefs.getUInt("interval", DEFAULT_PUSH_INTERVAL_MS);
    prefs.end();
    if (cfg.pushIntervalMs < 1000 || cfg.pushIntervalMs > 60000) {
        cfg.pushIntervalMs = DEFAULT_PUSH_INTERVAL_MS;
    }
}

void saveConfig() {
    prefs.begin("bustrack", false);
    prefs.putString("ssid", cfg.staSsid);
    prefs.putString("pass", cfg.staPass);
    prefs.putString("server", cfg.serverBaseUrl);
    prefs.putString("provKey", cfg.provisionKey);
    prefs.putString("devKey", cfg.deviceKey);
    prefs.putUInt("interval", cfg.pushIntervalMs);
    prefs.end();
}

void saveDeviceKey(const String& key) {
    cfg.deviceKey = key;
    prefs.begin("bustrack", false);
    prefs.putString("devKey", cfg.deviceKey);
    prefs.end();
}

void startStaWifi() {
    lastWifiReconnectMs = millis();
    if (!cfg.staSsid.length() || cfg.staSsid == "YOUR_WIFI_SSID" ||
        cfg.staPass == "YOUR_ROUTER_PASSWORD") {
        return;
    }
    WiFi.disconnect(false);
    WiFi.begin(cfg.staSsid.c_str(), cfg.staPass.c_str());
    Serial.print("Wi-Fi connecting to: ");
    Serial.println(cfg.staSsid);
}

bool splitCsvFields(const char* sentence, char* scratch, size_t scratchSize, const char* fields[], int maxFields, int& count) {
    count = 0;
    if (!sentence || !sentence[0]) return false;
    size_t len = strnlen(sentence, scratchSize - 1);
    memcpy(scratch, sentence, len);
    scratch[len] = 0;
    char* star = strchr(scratch, '*');
    if (star) *star = 0;
    char* p = scratch;
    while (p && count < maxFields) {
        fields[count++] = p;
        char* comma = strchr(p, ',');
        if (!comma) break;
        *comma = 0;
        p = comma + 1;
    }
    return count > 0;
}

bool parseNmeaCoord(const char* raw, const char* hemi, bool isLat, double& outDeg) {
    if (!raw || !raw[0] || !hemi || !hemi[0]) return false;
    char dir = hemi[0];
    if (isLat && dir != 'N' && dir != 'S') return false;
    if (!isLat && dir != 'E' && dir != 'W') return false;
    double v = atof(raw);
    int whole = static_cast<int>(v / 100.0);
    double mins = v - (whole * 100.0);
    if (mins < 0.0 || mins >= 60.0) return false;
    double dec = whole + (mins / 60.0);
    if (dec > (isLat ? 90.0 : 180.0)) return false;
    if (dir == 'S' || dir == 'W') dec = -dec;
    outDeg = dec;
    return true;
}

bool formatIsoUtc(const char* dateStr, const char* timeStr, char* out, size_t outSize) {
    if (!dateStr || !timeStr || strlen(dateStr) < 6 || strlen(timeStr) < 6) return false;
    for (int i = 0; i < 6; ++i) {
        if (dateStr[i] < '0' || dateStr[i] > '9') return false;
        if (timeStr[i] < '0' || timeStr[i] > '9') return false;
    }
    int dd = (dateStr[0] - '0') * 10 + (dateStr[1] - '0');
    int mm = (dateStr[2] - '0') * 10 + (dateStr[3] - '0');
    int yy = 2000 + (dateStr[4] - '0') * 10 + (dateStr[5] - '0');
    int hh = (timeStr[0] - '0') * 10 + (timeStr[1] - '0');
    int mi = (timeStr[2] - '0') * 10 + (timeStr[3] - '0');
    int ss = (timeStr[4] - '0') * 10 + (timeStr[5] - '0');
    if (mm < 1 || mm > 12 || dd < 1 || dd > 31 || hh > 23 || mi > 59 || ss > 59) return false;
    snprintf(out, outSize, "%04d-%02d-%02dT%02d:%02d:%02dZ", yy, mm, dd, hh, mi, ss);
    return true;
}

int httpPostJson(const String& url, const String& payload, const char* authHeaderName, const String& authHeaderVal, const String& extraKey, String& outResp) {
    WiFiClient* plainClient = nullptr;
    WiFiClientSecure* secureClient = nullptr;
    int code = -1;

    {
        HTTPClient http;
        http.setConnectTimeout(1500);
        http.setTimeout(1500);

        bool begun = false;
        if (url.startsWith("https://")) {
            secureClient = new WiFiClientSecure();
            if (!secureClient) return -1;
            secureClient->setInsecure();
            begun = http.begin(*secureClient, url);
        } else {
            plainClient = new WiFiClient();
            if (!plainClient) return -1;
            begun = http.begin(*plainClient, url);
        }

        if (begun) {
            http.addHeader("Content-Type", "application/json");
            http.addHeader(authHeaderName, authHeaderVal);
            if (extraKey.length()) {
                http.addHeader("X-Device-Key", extraKey);
            }
            readGps();
            code = http.POST(payload);
            if (code > 0) outResp = http.getString();
            http.end();
            readGps();
        }
    }

    delete plainClient;
    delete secureClient;
    return code;
}

bool provisionDevice() {
    if (WiFi.status() != WL_CONNECTED || !cfg.serverBaseUrl.length()) return false;

    String url = cfg.serverBaseUrl + "/api/hardware/gps/provision";
    String payload = "{\"deviceId\":\"" + jsonEscape(deviceId) + "\","
                     "\"manufacturer\":\"ESP32-C3 + u-blox NEO-M8N\","
                     "\"model\":\"BusTracker-C3 v4.3\","
                     "\"protocol\":\"wifi_http_json\","
                     "\"ssid\":\"" + jsonEscape(WiFi.SSID()) + "\","
                     "\"ip\":\"" + WiFi.localIP().toString() + "\","
                     "\"rssi\":" + String(WiFi.RSSI()) + "}";

    String resp;
    int code = httpPostJson(url, payload, "X-Provision-Key", cfg.provisionKey, cfg.deviceKey, resp);

    lastHttpCode = code;
    if (code == 200 || code == 201) {
        String newKey = extractJsonString(resp, "deviceKey");
        if (newKey.length() > 0) {
            saveDeviceKey(newKey);
        }
        String vCode = extractJsonString(resp, "vehicleCode");
        String vPlate = extractJsonString(resp, "registrationNumber");
        boundVehicleCode = vCode;
        boundPlate = vPlate;
        lastCloudStatus = vCode.length()
            ? ("Bound to " + vCode + (vPlate.length() ? " (" + vPlate + ")" : ""))
            : "Provisioned (awaiting bus claim in UI)";
        return cfg.deviceKey.length() > 0;
    }

    lastCloudStatus = "Provision failed (HTTP " + String(code) + ")";
    return false;
}

void pushTelemetry() {
    if (WiFi.status() != WL_CONNECTED || !cfg.serverBaseUrl.length() || !cfg.deviceKey.length()) {
        return;
    }

    uint32_t now = millis();
    bool rmcFresh = rmc.text[0] && (now - rmc.receivedAt < MAX_AGE_MS);
    bool ggaFresh = gga.text[0] && (now - gga.receivedAt < MAX_AGE_MS);

    bool fixValid = false;
    double lat = 0.0;
    double lng = 0.0;
    double speedKmh = 0.0;
    double heading = 0.0;
    int satellites = 0;
    double hdop = -1.0;
    char isoTs[28] = {};
    bool hasIsoTs = false;

    if (rmcFresh) {
        char scratch[128];
        const char* f[16] = {};
        int nf = 0;
        if (splitCsvFields(rmc.text, scratch, sizeof(scratch), f, 16, nf) && nf >= 10) {
            if (strcmp(f[2], "A") == 0) {
                double parsedLat = 0.0, parsedLng = 0.0;
                if (parseNmeaCoord(f[3], f[4], true, parsedLat) &&
                    parseNmeaCoord(f[5], f[6], false, parsedLng) &&
                    !(parsedLat == 0.0 && parsedLng == 0.0)) {
                    fixValid = true;
                    lat = parsedLat;
                    lng = parsedLng;
                }
            }
            if (f[7][0]) speedKmh = atof(f[7]) * 1.852;
            if (f[8][0]) heading = atof(f[8]);
            hasIsoTs = formatIsoUtc(f[9], f[1], isoTs, sizeof(isoTs));
        }
    }

    if (ggaFresh) {
        char scratch[128];
        const char* f[16] = {};
        int nf = 0;
        if (splitCsvFields(gga.text, scratch, sizeof(scratch), f, 16, nf) && nf >= 9) {
            if (f[7][0]) satellites = atoi(f[7]);
            if (f[8][0]) hdop = atof(f[8]);
            if (!fixValid && atoi(f[6]) > 0) {
                double parsedLat = 0.0, parsedLng = 0.0;
                if (parseNmeaCoord(f[2], f[3], true, parsedLat) &&
                    parseNmeaCoord(f[4], f[5], false, parsedLng) &&
                    !(parsedLat == 0.0 && parsedLng == 0.0)) {
                    fixValid = true;
                    lat = parsedLat;
                    lng = parsedLng;
                }
            }
        }
    }

    if (speedKmh < 0.0) speedKmh = 0.0;
    if (speedKmh > 240.0) speedKmh = 240.0;

    String payload = "{\"imei\":\"" + jsonEscape(deviceId) + "\","
                     "\"fixValid\":" + String(fixValid ? "true" : "false") + ","
                     "\"lat\":" + String(fixValid ? lat : 0.0, 6) + ","
                     "\"lng\":" + String(fixValid ? lng : 0.0, 6) + ","
                     "\"speedKmh\":" + String(fixValid ? speedKmh : 0.0, 1) + ","
                     "\"heading\":" + String(fixValid ? heading : 0.0, 0) + ","
                     "\"satellites\":" + String(satellites) + ","
                     "\"rssi\":" + String(WiFi.RSSI()) + ","
                     "\"ssid\":\"" + jsonEscape(WiFi.SSID()) + "\","
                     "\"ip\":\"" + WiFi.localIP().toString() + "\","
                     "\"ignition\":true";

    if (accuracyValid && (now - accuracyAt) < 5000) {
        payload += ",\"accuracyMeters\":" + String(horizontalMm / 1000.0, 1);
    } else if (hdop > 0.0) {
        payload += ",\"accuracyMeters\":" + String(hdop * 2.5, 1);
    }

    if (hasIsoTs) {
        payload += ",\"gpsTimestamp\":\"" + String(isoTs) + "\"";
    }
    payload += "}";

    String url = cfg.serverBaseUrl + "/api/hardware/gps/ingest";
    String resp;
    int code = httpPostJson(url, payload, "X-Device-Key", cfg.deviceKey, "", resp);

    lastHttpCode = code;
    if (code == 200) {
        String vCode = extractJsonString(resp, "vehicleCode");
        String vPlate = extractJsonString(resp, "registrationNumber");
        if (vCode.length()) boundVehicleCode = vCode;
        if (vPlate.length()) boundPlate = vPlate;
        lastCloudStatus = boundVehicleCode.length()
            ? ("Live -> " + boundVehicleCode + (boundPlate.length() ? " (" + boundPlate + ")" : ""))
            : "Live telemetry accepted";
    } else if (code == 409) {
        boundVehicleCode = "";
        boundPlate = "";
        lastCloudStatus = "Provisioned · Waiting for admin claim in BusTracker";
    } else if (code == 401) {
        // Key was rotated or wiped server-side; clear so loop() re-provisions automatically.
        saveDeviceKey("");
        lastCloudStatus = "Device key expired · Re-provisioning";
    } else {
        lastCloudStatus = "Server HTTP " + String(code);
    }
}

void sendGps() {
    String body;
    body.reserve(260);
    uint32_t now = millis();
    auto append = [&](const Sentence& s) {
        if (s.text[0] && now - s.receivedAt < MAX_AGE_MS) {
            body += s.text;
            body += '\n';
        }
    };
    if (now - rmc.receivedAt >= now - gga.receivedAt) {
        append(rmc);
        append(gga);
    } else {
        append(gga);
        append(rmc);
    }
    if (now - skyAt < MAX_AGE_MS) body += completedSky;
    double total = 0;
    for (unsigned i = 0; i < periodCount; ++i) total += recentPeriods[i];
    unsigned long openGap = epochCount ? millis() - lastEpochMs : 0;
    server.sendHeader("X-Rate-Status", rateStatus);
    server.sendHeader("X-ESP-RX", String(GPS_RX));
    server.sendHeader("X-ESP-TX", String(GPS_TX));
    server.sendHeader("X-Gps-Hz", String(openGap >= MAX_AGE_MS || !total ? 0.0 : 1000.0 * periodCount / total, 2));
    server.sendHeader("X-Gap", String(openGap > longestGap ? openGap : longestGap));
    server.sendHeader("X-Bad", String(badChecksum));
    server.sendHeader("X-Rx-Bytes", String(uartRxBytes));
    server.sendHeader("X-Uptime", String(millis()));
    server.sendHeader("X-HAcc-Mm", accuracyValid && now - accuracyAt < 5000 ? String(horizontalMm) : String("-1"));
    server.sendHeader("X-First-Fix-Ms", haveFirstFix ? String(firstFixMs) : String("-1"));
    server.sendHeader("X-Reading-Age-Ms", (rmc.text[0] || gga.text[0]) ? String(now - lastSentenceMs) : String("-1"));
    server.sendHeader("Cache-Control", "no-store");
    server.send(200, "text/plain", body);
}

void sendSetupPage() {
    String staState = WiFi.status() == WL_CONNECTED
        ? ("Connected (" + WiFi.localIP().toString() + ", " + String(WiFi.RSSI()) + " dBm)")
        : "Not connected";
    String html = F("<!doctype html><html lang='en'><meta charset='utf-8'>"
                    "<meta name='viewport' content='width=device-width,initial-scale=1'>"
                    "<title>BusTracker-C3 Fleet Setup</title>"
                    "<style>body{font-family:system-ui,sans-serif;max-width:640px;margin:24px auto;padding:0 16px;background:#f6f5f2;color:#232526}"
                    ".card{background:#fff;border:1px solid #d8d6d1;border-radius:14px;padding:20px;margin:14px 0}"
                    "label{display:block;font-weight:600;font-size:13px;margin:12px 0 4px}"
                    "input{width:100%;box-sizing:border-box;padding:10px;border:1px solid #ccc;border-radius:8px;font:inherit}"
                    "button{background:#af2434;color:#fff;border:0;border-radius:8px;padding:11px 18px;font-weight:700;cursor:pointer;margin-top:14px}"
                    "button.sec{background:#374151;margin-left:8px}code{background:#eee;padding:2px 6px;border-radius:5px}</style>"
                    "<h1>BusTracker-C3 Setup</h1>"
                    "<p><a href='/'>&larr; Back to Satellite Dashboard</a></p>"
                    "<div class='card'><strong>Hardware Device ID:</strong> <code>");
    html += htmlEscape(deviceId);
    html += F("</code><br><strong>Router Wi-Fi:</strong> ");
    html += htmlEscape(staState);
    html += F("<br><strong>Device Key:</strong> <code>");
    html += cfg.deviceKey.length() ? ("Saved (****" + htmlEscape(cfg.deviceKey.substring(cfg.deviceKey.length() > 4 ? cfg.deviceKey.length() - 4 : 0)) + ")") : "Not provisioned yet";
    html += F("</code><br><strong>Cloud Sync:</strong> ");
    html += htmlEscape(lastCloudStatus);
    html += F("<br><strong>GPS UART (GPIO 4):</strong> ");
    html += String(uartRxBytes);
    html += F(" bytes received · ");
    html += String(epochCount);
    html += F(" RMC epochs · ");
    html += String(badChecksum);
    html += F(" bad checksums");
    html += F("</div><form class='card' method='POST' action='/setup'>"
              "<label>Bus Router / Hotspot Wi-Fi SSID</label>"
              "<input name='ssid' required value='");
    html += htmlEscape(cfg.staSsid);
    html += F("'><label>Wi-Fi Password</label>"
              "<input name='pass' type='password' value='");
    html += htmlEscape(cfg.staPass);
    html += F("'><label>BusTracker Server URL (e.g. http://104.64.219.100 or https://fleet.example.lk)</label>"
              "<input name='server' required value='");
    html += htmlEscape(cfg.serverBaseUrl);
    html += F("'><label>Fleet Provision Key</label>"
              "<input name='provKey' required value='");
    html += htmlEscape(cfg.provisionKey);
    html += F("'><label>Push Interval (ms, 1000 - 60000)</label>"
              "<input name='interval' type='number' min='1000' max='60000' value='");
    html += String(cfg.pushIntervalMs);
    html += F("'><button type='submit'>Save &amp; Reconnect</button>"
              "</form><form class='card' method='POST' action='/reprovision'>"
              "<p style='margin:0 0 8px'>Clear saved device key and re-provision with the server:</p>"
              "<button class='sec' type='submit'>Re-provision Device Key</button></form></html>");
    server.sendHeader("Cache-Control", "no-store");
    server.send(200, "text/html; charset=utf-8", html);
}

static const char PAGE[] PROGMEM = R"GPSPAGE(<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Bus GPS · Satellite dashboard v4.3</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f6f5f2;color:#232526;font:16px "Inter",system-ui,sans-serif}header,main{max-width:1060px;margin:auto;padding:24px}header{display:flex;align-items:center;gap:12px;border-bottom:1px solid #d8d6d1;font-weight:750}header b{background:#b72837;border-radius:9px;padding:8px 11px;color:white}header small{margin-left:auto;color:#5e6367}h1{font-size:clamp(32px,5vw,56px);letter-spacing:-.06em;margin:15px 0}.bar{display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin-bottom:24px}button,a{font:inherit;font-weight:650}button{background:#af2434;color:white;padding:11px 18px;border:0;border-radius:8px;cursor:pointer}button:disabled{opacity:.55}#msg{color:#555}section{background:white;border:1px solid #d8d6d1;border-radius:15px;padding:20px}h2,p{margin:0}h2{font-size:16px}canvas{width:100%;height:260px;display:block;margin:12px 0}.foot,.cards{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap}.foot{color:#565a60;font-size:14px}a{color:#a51f30}.cards{margin:12px 0}.cards section{flex:1;min-width:145px}.cards strong{font:650 32px system-ui;display:block;margin-top:7px}.cards small{font-size:14px;color:#62666a}.coord{font-family:monospace}#fix{color:#9c2632}

.signal{display:grid;grid-template-columns:92px 1fr 28px;align-items:center;gap:8px;margin:8px 0;font-size:13px;font-variant-numeric:tabular-nums}.signal div{height:8px;background:#eee;border-radius:6px;overflow:hidden}.signal i{background:#b02536;height:100%;display:block;transition:width .65s ease}.split{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:12px 0}.split small{color:#62666a}#signals{max-height:320px;overflow:auto}#sky{width:min(100%,320px);height:auto;margin:auto}#needle{display:inline-block;color:#b02536;transition:transform .65s ease,opacity .25s}#progress{width:100%;accent-color:#b02536}.cards strong{font-variant-numeric:tabular-nums}#clock{font-size:20px}@media(max-width:600px){.split{grid-template-columns:1fr}}@media(prefers-reduced-motion:reduce){*,*::before,*::after{transition:none!important}}
#lab{margin:16px 0}#lab p,#lab label{display:block;margin:10px 0}#lab input,#lab select{font:inherit;padding:7px}#lab button{margin:4px}#lab pre{white-space:pre-wrap}#results{max-height:220px;overflow:auto}</style>
<header><b>↗️</b> Bus tracker <a href="/setup" style="margin-left:12px;font-size:14px">Wi-Fi &amp; Fleet Setup</a> <small>ESP32-C3 · v4.3</small></header><main><h1>Satellite dashboard</h1>
<div class="bar"><span role="status" id="msg">Waiting for the GPS receiver…</span></div>
<section id="lab"><h2>Field tests</h2>
<p id="health">Waiting for receiver statistics…</p>
<button id="rate5">Set 5 Hz</button><button id="rate1">Restore 1 Hz</button><p id="rateStatus"></p>
<p id="wiring"></p><button id="identify">Read receiver info</button><pre id="identity"></pre>
<label>Test <select id="kind"><option value="A">Antenna A · 5 min</option><option value="B">Antenna B · 5 min</option><option value="recovery">Signal recovery</option><option value="motion">Park → move → stop</option><option value="reference">Known position · 10 min</option></select></label>
<div id="reference" hidden><label>Reference latitude <input id="refLat" type="number" step="any" min="-90" max="90"></label> <label>Longitude <input id="refLon" type="number" step="any" min="-180" max="180"></label></div>
<p id="instructions"></p>
<button id="begin">Start test</button> <button id="mark" hidden></button> <button id="end" hidden>Finish</button> <button id="csv" disabled>Download CSV</button>
<p id="live" role="status"></p><div id="results"></div><small>Keep this page open. Export before refreshing. CSV includes coordinates.</small>
</section>
<div class="split"><section><h2>Satellite sky plot</h2><canvas id="sky" aria-label="Satellite positions: north up, centre overhead"></canvas><small>Centre is overhead · red dots used in fix</small></section><section><h2>Signals in view · <span id="visible">—</span></h2><small>Strongest signal per satellite (dB-Hz) · • used in fix</small><div id="signals"></div></section></div>
<section><h2>Position trail</h2><canvas id="plot" aria-label="Recent positions relative to each other, north up"></canvas><div class="foot"><span id="coords" class="coord">Waiting for coordinates</span><a id="maps" hidden target="_blank" rel="noreferrer">Open in Google Maps ↗️</a></div></section>
<div class="cards"><section><h2>Speed</h2><strong id="speed">—</strong><small>km/h</small></section><section><h2>GPS fix</h2><strong id="fix">—</strong><small id="time">UTC</small></section><section><h2>Satellites used</h2><strong id="sats">—</strong><small>From GGA</small></section><section><h2>HDOP</h2><strong id="hdop">—</strong><small>From GGA</small></section></div>
<div class="cards"><section><h2>First fix after ESP boot</h2><strong id="first">—</strong><small>seconds</small></section><section><h2>Last GPS reading</h2><strong id="age">—</strong><small>seconds ago · RMC or GGA</small></section><section><h2>Altitude</h2><strong id="alt">—</strong><small>metres above mean sea level</small></section></div>
<div class="cards"><section><h2>Course over ground</h2><strong><span id="needle">↑</span> <span id="course">—</span></strong><small>Clockwise from north</small></section><section><h2>Fix dimension</h2><strong id="mode">—</strong><small>From GSA</small></section><section><h2>Horizontal accuracy</h2><strong id="hacc">—</strong><small>Receiver estimate · metres (UBX)</small></section><section><h2>Sri Lanka time</h2><strong id="clock">—</strong><small>GPS date and time</small></section></div>
<section><h2>Stationary test</h2><p style="margin:8px 0 14px">Keep the antenna still for 60 seconds. Keep this page open during the test.</p>
<progress id="progress" max="60" value="0" aria-label="Elapsed test seconds"></progress><button id="startTest" disabled>Start 60 s test</button><p id="result" role="status" style="margin-top:12px">Waiting for a valid position.</p></section></main>
<script>
const el=id=>document.getElementById(id);
let points=[],lastSeen=0,lastGga=0,lastSpeed=0,epoch='';
let test=null, timer=0, latestEpoch='', validRmc=false;
function renderTest(done=false){
 const count=test.count;
 const summary=count ? count+' samples · Max offset from first fix: '+test.maxDistance.toFixed(1)+' m · Peak speed: '+(test.peak===null?'—':test.peak.toFixed(1)+' km/h') : 'No fresh valid samples';
 const seconds=Math.max(0,Math.ceil((test.end-performance.now())/1000));
 el('progress').value=done?60:60-seconds;
 el('result').textContent=(done?'Finished · ':seconds+' s left · ')+summary;
}
function finishTest(){
 clearInterval(timer);renderTest(true);test=null;el('startTest').disabled=!validRmc;
}
el('startTest').onclick=()=>{
 if(!validRmc || test)return;
 test={end:performance.now()+60000,last:latestEpoch,count:0,origin:null,maxDistance:0,peak:null};
 el('startTest').disabled=true;renderTest();
 timer=setInterval(()=>{if(performance.now()>=test.end)finishTest();else renderTest()},250);
};
function sample(time,lat,lon,knots){
 latestEpoch=time;validRmc=true;el('startTest').disabled=!!test;
 if(!test || time===test.last || performance.now()>=test.end)return;
 test.last=time;test.count++;
 if(!test.origin)test.origin=[lat,lon];
 const [a,b]=test.origin;
 const east=(lon-b)*111320*Math.cos(a*Math.PI/180);
 test.maxDistance=Math.max(test.maxDistance,Math.hypot((lat-a)*111320,east));
 if(knots!=='' && Number.isFinite(Number(knots)))test.peak=Math.max(test.peak||0,Number(knots)*1.852);
}
let marker=null, animation=0;
function moveMarker(lat,lon){
 if(marker && marker[0]===lat && marker[1]===lon)return;
 cancelAnimationFrame(animation);
 const from=marker||[lat,lon],start=performance.now();
 const duration=window.matchMedia('(prefers-reduced-motion: reduce)').matches?0:650;
 function frame(now){
  const t=duration?Math.min(1,Math.max(0,(now-start)/duration)):1;
  marker=[from[0]+(lat-from[0])*t,from[1]+(lon-from[1])*t];
  draw();
  if(t<1)animation=requestAnimationFrame(frame);
 }
 frame(start);
}
function draw(){
 const c=el('plot'),w=c.clientWidth,h=c.clientHeight,d=devicePixelRatio;
 c.width=w*d;c.height=h*d;const ctx=c.getContext('2d');ctx.scale(d,d);
 ctx.fillStyle='#f6f6f2';ctx.fillRect(0,0,w,h);ctx.strokeStyle='#e2e2da';
 ctx.beginPath();for(let x=0;x<w;x+=32){ctx.moveTo(x,0);ctx.lineTo(x,h)}for(let y=0;y<h;y+=32){ctx.moveTo(0,y);ctx.lineTo(w,y)}ctx.stroke();
 ctx.font='13px system-ui';ctx.fillStyle='#50545a';ctx.fillText('↑ N',14,22);
 if(!points.length){ctx.textAlign='center';ctx.fillText('Waiting for a GPS fix',w/2,h/2);return}
 const [a,b]=points[0],xy=points.map(([lat,lon])=>[(lon-b)*111320*Math.cos(a*Math.PI/180),(lat-a)*111320]);
 const xs=xy.map(p=>p[0]),ys=xy.map(p=>p[1]),x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
 const scale=Math.min((w-60)/Math.max(20,x1-x0),(h-60)/Math.max(20,y1-y0));
 const pos=xy.map(([x,y])=>[w/2+(x-(x0+x1)/2)*scale,h/2-(y-(y0+y1)/2)*scale]);
 ctx.beginPath();pos.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.strokeStyle='#b02536';ctx.lineWidth=2;ctx.stroke();
 const m=marker||points.at(-1);const x=w/2+((m[1]-b)*111320*Math.cos(a*Math.PI/180)-(x0+x1)/2)*scale;const y=h/2-((m[0]-a)*111320-(y0+y1)/2)*scale;ctx.beginPath();ctx.arc(x,y,6,0,2*Math.PI);ctx.fillStyle='#b02536';ctx.fill();
}
function resetFix(label){validRmc=false;el('startTest').disabled=true;el('alt').textContent='—';heading('',false);el('fix').textContent=label;el('speed').textContent='—';el('maps').hidden=true;el('coords').textContent=points.length?'Last recorded trail':'Waiting for coordinates'}
const names={GP:'GPS',GA:'Galileo',GB:'BeiDou',BD:'BeiDou',GL:'GLONASS',GQ:'QZSS',GI:'NavIC'};
const systems=['','GPS','GLONASS','Galileo','BeiDou','QZSS','NavIC'];
function showSky(lines){
 const satellites=new Map(), used=new Set(), modes=[];
 for(const line of lines){
  const f=line.split('*')[0].split(','), talk=f[0].slice(1,3), type=f[0].slice(3);
  if(type==='GSA'){
   modes.push(Number(f[2]));
   const system=systems[Number(f[18])]||names[talk]||talk;
   for(const id of f.slice(3,15))if(id)used.add(system+' '+Number(id));
  }
  if(type!=='GSV')continue;
  for(let i=4;i+3<f.length;i+=4){
   if(!f[i])continue;
   const key=(names[talk]||talk)+' '+Number(f[i]);
   const sat=satellites.get(key)||{key,el:null,az:null,signal:null};
   if(f[i+1] && f[i+2]){sat.el=Number(f[i+1]);sat.az=Number(f[i+2])}
   if(f[i+3])sat.signal=Math.max(sat.signal||0,Number(f[i+3]));
   satellites.set(key,sat);
  }
 }
 const mode=Math.max(0,...modes);
 el('mode').textContent=['—','No fix','2D','3D'][mode]||'—';
 el('visible').textContent=lines.some(l=>l.slice(3,6)==='GSV')?satellites.size:'—';
 const list=el('signals'), items=[...satellites.values()].sort((a,b)=>a.key.localeCompare(b.key,undefined,{numeric:true}));
 const strengths=items.map(s=>s.signal).filter(Number.isFinite).sort((a,b)=>b-a);
 topFour=strengths.length>=4?strengths.slice(0,4).reduce((a,b)=>a+b,0)/4:null;
 const old=new Map([...list.children].map(row=>[row.dataset.key,row]));
 for(const sat of items){
  let row=old.get(sat.key);
  if(!row){
   row=document.createElement('div');row.className='signal';row.dataset.key=sat.key;
   row.innerHTML='<span></span><div><i></i></div><b></b>';
   list.appendChild(row);
  }
  old.delete(sat.key);
  row.children[0].textContent=sat.key+(used.has(sat.key)?' •':'');
  row.querySelector('i').style.width=Math.min(100,(sat.signal||0)*2)+'%';
  row.children[2].textContent=sat.signal??'—';
 }
 old.forEach(row=>row.remove());
 const canvas=el('sky'), ctx=canvas.getContext('2d'), side=320;
 canvas.width=canvas.height=side*devicePixelRatio;ctx.scale(devicePixelRatio,devicePixelRatio);
 const mid=side/2,r=123;
 ctx.strokeStyle='#d9dfda';ctx.fillStyle='#515653';ctx.textAlign='center';ctx.font='12px system-ui';
 for(const rad of [r,r*2/3,r/3]){ctx.beginPath();ctx.arc(mid,mid,rad,0,2*Math.PI);ctx.stroke()}
 ctx.beginPath();ctx.moveTo(mid-r,mid);ctx.lineTo(mid+r,mid);ctx.moveTo(mid,mid-r);ctx.lineTo(mid,mid+r);ctx.stroke();
 for(const [label,x,y] of [['N',mid,22],['E',304,mid],['S',mid,307],['W',16,mid]])ctx.fillText(label,x,y);
 for(const s of items){
  if(s.el===null||s.az===null)continue;
  const radius=r*(1-s.el/90),az=s.az*Math.PI/180;
  const x=mid+Math.sin(az)*radius,y=mid-Math.cos(az)*radius;
  ctx.fillStyle=used.has(s.key)?'#b22639':'#757d80';ctx.beginPath();ctx.arc(x,y,4,0,Math.PI*2);ctx.fill();
  ctx.fillText(s.key.slice(0,1)+s.key.split(' ').pop(),x,y-7);
 }
}
let angle=0;
function heading(course,valid){
 const has=valid&&course!==''&&Number.isFinite(Number(course));
 el('course').textContent=has?Number(course).toFixed(0)+'°':'—';
 el('needle').style.opacity=has?'1':'0.2';
 if(has){angle+=((Number(course)-angle)%360+540)%360-180;el('needle').style.transform='rotate('+angle+'deg)'}
}
function localClock(date,time){
 if(!/^\d{6}$/.test(date)||!/^\d{6}/.test(time))return '—';
 const utc=Date.UTC(2000+Number(date.slice(4)),Number(date.slice(2,4))-1,Number(date.slice(0,2)),Number(time.slice(0,2)),Number(time.slice(2,4)),Number(time.slice(4,6)));
 return new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Colombo',dateStyle:'medium',timeStyle:'medium'}).format(utc);
}

function degrees(raw,dir,isLat){
 if(!(isLat?/^\d{4}(\.\d+)?$/:/^\d{5}(\.\d+)?$/).test(raw)||!(isLat?/^[NS]$/:/^[EW]$/).test(dir))return NaN;
 const v=Number(raw),minutes=v%100,decimal=Math.floor(v/100)+minutes/60;
 return minutes<60&&decimal<=(isLat?90:180)?decimal*('SW'.includes(dir)?-1:1):NaN;
}
function sentence(line){
 const match=/^\$([^*]+)\*([\da-f]{2})$/i.exec(line.trim());if(!match)return;
 let sum=0;for(const ch of match[1])sum^=ch.charCodeAt(0);if(sum!==parseInt(match[2],16))return;
 const f=match[1].split(','),type=f[0].slice(2);if(!['RMC','GGA'].includes(type))return;
 const rmc=type==='RMC';if(rmc)el('clock').textContent=localClock(f[9],f[1]);lastSeen=Date.now();el('msg').textContent='Receiving GPS data';
 el('time').textContent=f[1].slice(0,6).replace(/^(..)(..)(..)$/,'$1:$2:$3')+' UTC';
 if(!rmc){lastGga=lastSeen;el('sats').textContent=f[7]||'—';el('hdop').textContent=Number(f[6])>0?f[8]||'—':'—'}
 if(rmc?f[2]!=='A':!(Number(f[6])>0)){resetFix('No fix');return}
 const i=rmc?3:2,lat=degrees(f[i],f[i+1],true),lon=degrees(f[i+2],f[i+3],false);
 if(!Number.isFinite(lat)||!Number.isFinite(lon)){resetFix('No fix');return}
 el('fix').textContent='Valid';el('coords').textContent=lat.toFixed(6)+', '+lon.toFixed(6);
 el('maps').href='https://www.google.com/maps?q='+lat+','+lon;el('maps').hidden=false;
 if(!rmc)el('alt').textContent=f[10]==='M' && f[9] ? f[9] : '—';
 if(rmc){heading(f[8],true);sample(f[9]+' '+f[1],lat,lon,f[7]);if(!test && !timer)el('result').textContent='Ready. Place the antenna at the test position.';lastSpeed=lastSeen;el('speed').textContent=f[7]&&Number.isFinite(Number(f[7]))?(Number(f[7])*1.852).toFixed(1):'—'}
 if(epoch===f[1]&&points.length)points.pop();epoch=f[1];points.push([lat,lon]);if(points.length>300)points.shift();moveMarker(lat,lon);
}
const help={
 A:'Place the antenna at position A. Keep it still for five minutes.',
 B:'Repeat at position B under comparable conditions. Results stay below for comparison.',
 recovery:'Start with a valid fix. Move under cover until fix is lost, then mark when back in open sky.',
 motion:'Start parked. Mark actual departure and stop. The trial movement threshold is 3 km/h.',
 reference:'Enter independently known coordinates and hold the antenna there for ten minutes.'
};
let run=null, runId=0, latestKey='', topFour=null, lastBoard=null;
const records=[],columns=['run','test','elapsed_s','event','gps_date_ddmmyy','gps_time_utc','valid','latitude','longitude','speed_kmh','satellites','hdop','strongest4_mean_dbhz','reference_error_m'];
function logRow(event,values=[]){
 if(!run)return;
 records.push([run.id,run.kind,((performance.now()-run.start)/1000).toFixed(2),event,...values]);
 el('csv').disabled=false;
}
function choose(){
 el('reference').hidden=el('kind').value!=='reference';
 el('instructions').textContent=help[el('kind').value];
}
el('kind').onchange=choose;choose();
function metres(a,b){const rad=Math.PI/180;
 const h=Math.sin((a[0]-b[0])*rad/2)**2+Math.cos(a[0]*rad)*Math.cos(b[0]*rad)*Math.sin((a[1]-b[1])*rad/2)**2;
 return 12742000*Math.asin(Math.sqrt(Math.min(1,h)));
}
function quantile(nums,p){const sorted=nums.slice().sort((a,b)=>a-b);return sorted.length?sorted[Math.ceil(p*sorted.length)-1].toFixed(1):'—'}
function fieldStart(){
 if(records.length>=19990){el('live').textContent='Export CSV and reload to start a new recording.';return}
 const kind=el('kind').value, ref=[el('refLat').value,el('refLon').value];
 if(kind==='reference'&&(ref.some(v=>!v.trim()||!Number.isFinite(+v))||Math.abs(+ref[0])>90||Math.abs(+ref[1])>180)){el('live').textContent='Enter valid decimal reference coordinates.';return}
 if(kind==='recovery'&&!validRmc){el('live').textContent='Wait for a valid GPS fix first.';return}
 run={id:++runId,kind,start:performance.now(),key:latestKey,n:0,good:0,goodMs:0,lastGood:false,signal:[],errors:[],ref:ref.map(Number),origin:null,drift:0,phase:0,streak:0,falseStarts:0,above:false,moveDelay:null,stopDelay:null,loss:false};
 el('begin').disabled=el('kind').disabled=true;el('end').hidden=false;
 el('mark').hidden=!['motion','recovery'].includes(kind);el('mark').textContent=kind==='motion'?'Mark departure':'Back in open sky';
 logRow('start');el('live').textContent='Recording…';
}
el('begin').onclick=fieldStart;
el('mark').onclick=()=>{
 if(!run)return;
 if(run.kind==='recovery'&&!run.loss){el('live').textContent='Wait for a no-fix reading or a receiver data gap first.';return}
 run.phase++;run.markTime=performance.now();run.streak=0;run.above=false;
 logRow(run.kind==='motion'?(run.phase===1?'departure':'stop'):'open_sky');
 if(run.kind==='motion'&&run.phase===1)el('mark').textContent='Mark actual stop';else el('mark').hidden=true;
};
function finish(reason='finished'){
 if(!run)return;logRow(reason);const r=run;
 let result=r.n+' unique timed readings · '+r.good+' valid';
 if(['A','B'].includes(r.kind)){
  result+=' · Observed valid time '+(100*r.goodMs/Math.max(1,performance.now()-r.start)).toFixed(0)+'% · Valid share of received readings '+(r.n?(100*r.good/r.n).toFixed(0)+'%':'—')+' · Max drift '+(r.origin?r.drift.toFixed(1)+' m':'—')+' · Median strongest-four mean '+quantile(r.signal,.5)+' dB-Hz';
 }else if(r.kind==='reference')result+=' · Median error '+quantile(r.errors,.5)+' m · P95 '+quantile(r.errors,.95)+' m';
 else if(r.kind==='recovery')result+=' · Recovery to 3 consecutive fixes '+(r.recovery==null?'incomplete':r.recovery+' s');
 else result+=' · Parked false starts '+r.falseStarts+' · Departure delay '+(r.moveDelay??'—')+' s · Stop delay '+(r.stopDelay??'—')+' s';
 const p=document.createElement('p');p.textContent='#'+r.id+' '+r.kind+' · '+reason+' · '+result;el('results').prepend(p);
 run=null;el('begin').disabled=el('kind').disabled=false;el('mark').hidden=el('end').hidden=true;el('live').textContent='Results ready.';
}
el('end').onclick=()=>finish();
function fieldRead(frames){
 const split=l=>l.split('*')[0].split(',');
 const raw=frames.find(l=>l.slice(3,6)==='RMC');
 if(!raw){if(run){run.lastGood=false;run.streak=0;if(!run.dataGap)logRow('no_rmc');run.dataGap=true;run.loss=true}return}
 if(run)run.dataGap=false;
 const f=split(raw),key=f[9]+' '+f[1];latestKey=key;
 if(!run)return;
 if(f[2]!=='A'){run.loss=true;run.lastGood=false;run.streak=0}
 if(!f[1]||run.key===key)return;
 const r=run;r.key=key;
 const lat=degrees(f[3],f[4],true),lon=degrees(f[5],f[6],false),valid=f[2]==='A'&&Number.isFinite(lat)&&Number.isFinite(lon);
 const speed=valid&&f[7]&&Number.isFinite(+f[7])?+f[7]*1.852:null;
 const gga=frames.filter(l=>l.slice(3,6)==='GGA').map(split).find(g=>g[1]===f[1]);
 const gap=performance.now()-r.previous;
 if(r.lastGood && valid && gap<=1800)r.goodMs+=gap;
 r.lastGood=valid;
 r.n++;let err='';
 if(valid){r.good++;const pos=[lat,lon];r.origin??=pos;r.drift=Math.max(r.drift,metres(r.origin,pos));
 if(r.kind==='reference'){err=metres(r.ref,pos);r.errors.push(err)}}
 if(topFour!==null)r.signal.push(topFour);
 logRow('reading',[f[9],f[1],+valid,valid?lat:'',valid?lon:'',speed??'',gga?.[7]??'',gga?.[8]??'',topFour??'',err]);
 const now=performance.now();
 if(!valid)r.loss=true;
 if(r.kind==='recovery'&&r.phase){
  r.streak=valid&&(!r.previous||now-r.previous<1800)?r.streak+1:(valid?1:0);
  if(r.streak>=3){r.recovery=((now-r.markTime)/1000).toFixed(1);finish();return}
 }
 if(r.kind==='motion'&&speed!==null){
  const moving=speed>=3,delay=((now-r.markTime)/1000).toFixed(1);
  if((r.phase===0||r.phase===2&&r.stopDelay!==null)&&moving&&!r.above)r.falseStarts++;
  if(r.phase===1&&moving&&r.moveDelay===null)r.moveDelay=delay;
  if(r.phase===2&&!moving&&r.stopDelay===null)r.stopDelay=delay;
  r.above=moving;
 }
 r.previous=now;
}
setInterval(()=>{if(!run)return;const elapsed=(performance.now()-run.start)/1000;
 el('live').textContent=Math.floor(elapsed)+' s · '+run.n+' timed readings · '+run.good+' valid';
 if(elapsed>=({A:300,B:300,reference:600}[run.kind]||1800)||records.length>=20000)finish('time or recording limit');
},500);
el('csv').onclick=()=>{
 const csv=[columns,...records].map(r=>columns.map((_,i)=>'"'+String(r[i]??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');
 const url=URL.createObjectURL(new Blob([csv],{type:'text/csv'})),a=document.createElement('a');
 a.href=url;a.download='bus-gps-tests.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
};
for (const hz of [1,5]) el('rate'+hz).onclick=async()=>{
 try { const reply=await fetch('/rate/'+hz,{method:'POST'}); if(!reply.ok) alert(await reply.text()); }
 catch { alert('Reconnect to BusTracker-C3 Wi-Fi and try again.'); }
};
el('identify').onclick=async()=>{
 const button=el('identify');button.disabled=true;el('identity').textContent='Reading…';
 try{await fetch('/identity',{method:'POST'});for(let i=0;i<5;i++){
 await new Promise(resolve=>setTimeout(resolve,500));
 const reply=await fetch('/identity',{cache:'no-store'});if(reply.status===200){el('identity').textContent=await reply.text();return}}
 el('identity').textContent='No MON-VER reply. Check the displayed ESP TX wiring and receiver UBX support.';
 }catch{el('identity').textContent='ESP32 connection unavailable.'}finally{button.disabled=false}
};

async function refresh(){
 const abort=new AbortController();
 const timeout=setTimeout(()=>abort.abort(),3500);
 try{
  const response=await fetch('/gps',{cache:'no-store',signal:abort.signal});
  if(!response.ok)throw Error();
  for(const [field,header] of [['first','X-First-Fix-Ms'],['age','X-Reading-Age-Ms']]){
   const ms=response.headers.get(header);
   el(field).textContent=ms!==null && Number(ms)>=0?(Number(ms)/1000).toFixed(1):'—';
  }
  const lines=(await response.text()).trim();
  const frames=lines?lines.split('\n'):[];
  showSky(frames);
  const uptime=Number(response.headers.get('X-Uptime'));
  if(lastBoard!==null && uptime<lastBoard && run)finish('ESP restarted');
  lastBoard=uptime;
  el('wiring').textContent='GPS TX → ESP GPIO'+response.headers.get('X-ESP-RX')+' · ESP GPIO'+response.headers.get('X-ESP-TX')+' → GPS RX';
  el('rateStatus').textContent=response.headers.get('X-Rate-Status');
  el('health').textContent='Receiver output '+response.headers.get('X-Gps-Hz')+' Hz · Longest RMC gap '+(Number(response.headers.get('X-Gap'))/1000).toFixed(2)+' s · NMEA checksum mismatches '+response.headers.get('X-Bad');
  if(run&&run.linkDown){logRow('wifi_restored');run.linkDown=false}
  fieldRead(frames);
  const accuracy=response.headers.get('X-HAcc-Mm');
  el('hacc').textContent=accuracy!==null && Number(accuracy)>=0?(Number(accuracy)/1000).toFixed(1):'—';
  if(frames.some(l=>['RMC','GGA'].includes(l.slice(3,6)))){frames.forEach(sentence)}
  else{el('clock').textContent='—';resetFix('Waiting');el('time').textContent='UTC';el('msg').textContent='ESP32 connected · waiting for GPS data'}
  }catch{if(run){run.streak=0;run.lastGood=false;if(!run.linkDown)logRow('wifi_gap');run.linkDown=true}el('health').textContent='ESP32 offline';showSky([]);el('clock').textContent=el('hacc').textContent='—';el('age').textContent='—';resetFix('Offline');el('time').textContent='UTC';el('msg').textContent='Reconnect to BusTracker-C3 Wi-Fi'}
 finally{
  clearTimeout(timeout);
  if(Date.now()-lastGga>4500)el('alt').textContent=el('sats').textContent=el('hdop').textContent='—';
  if(Date.now()-lastSpeed>4500)el('speed').textContent='—';
  setTimeout(refresh,800);
 }
}
refresh();
window.addEventListener('resize',draw);draw();
</script></html>
)GPSPAGE";

void setup() {
    Serial.begin(115200);
    Serial1.setRxBufferSize(2048);
    Serial1.begin(9600, SERIAL_8N1, GPS_RX, GPS_TX);

    deviceId = buildChipDeviceId();
    apSsid = "BusTracker-C3-" + deviceId.substring(deviceId.length() - 4);
    loadConfig();

    WiFi.mode(WIFI_AP_STA);
    WiFi.setSleep(false);
    if (!WiFi.softAP(apSsid.c_str(), AP_PASSWORD)) {
        Serial.println("Wi-Fi AP startup failed.");
    }
    startStaWifi();

    Serial.print("Device ID: ");
    Serial.println(deviceId);
    Serial.print("Setup AP: ");
    Serial.print(apSsid);
    Serial.print(" -> http://");
    Serial.println(WiFi.softAPIP());

    server.on("/version", HTTP_GET, []() {
        server.sendHeader("Cache-Control", "no-store");
        server.send(200, "text/plain", "BusTracker-C3 v4.3 (" + deviceId + ")");
    });
    server.on("/status", HTTP_GET, []() {
        String json = "{\"deviceId\":\"" + jsonEscape(deviceId) + "\","
                      "\"apSsid\":\"" + jsonEscape(apSsid) + "\","
                      "\"staConnected\":" + String(WiFi.status() == WL_CONNECTED ? "true" : "false") + ","
                      "\"staIp\":\"" + WiFi.localIP().toString() + "\","
                      "\"provisioned\":" + String(cfg.deviceKey.length() ? "true" : "false") + ","
                      "\"vehicleCode\":\"" + jsonEscape(boundVehicleCode) + "\","
                      "\"lastHttpCode\":" + String(lastHttpCode) + ","
                      "\"uartRxBytes\":" + String(uartRxBytes) + ","
                      "\"badChecksum\":" + String(badChecksum) + ","
                      "\"cloudStatus\":\"" + jsonEscape(lastCloudStatus) + "\"}";
        server.sendHeader("Cache-Control", "no-store");
        server.send(200, "application/json", json);
    });
    server.on("/", HTTP_GET, []() {
        server.sendHeader("Cache-Control", "no-store");
        server.send_P(200, "text/html; charset=utf-8", PAGE);
    });
    server.on("/setup", HTTP_GET, sendSetupPage);
    server.on("/setup", HTTP_POST, []() {
        if (server.hasArg("ssid")) cfg.staSsid = server.arg("ssid");
        if (server.hasArg("pass")) cfg.staPass = server.arg("pass");
        if (server.hasArg("server")) cfg.serverBaseUrl = normalizeBaseUrl(server.arg("server"));
        if (server.hasArg("provKey")) cfg.provisionKey = server.arg("provKey");
        if (server.hasArg("interval")) {
            uint32_t iv = static_cast<uint32_t>(server.arg("interval").toInt());
            if (iv >= 1000 && iv <= 60000) cfg.pushIntervalMs = iv;
        }
        cfg.staSsid.trim();
        cfg.provisionKey.trim();
        saveConfig();
        startStaWifi();
        lastProvisionAttemptMs = 0;
        server.sendHeader("Location", "/setup");
        server.send(303);
    });
    server.on("/reprovision", HTTP_POST, []() {
        saveDeviceKey("");
        boundVehicleCode = "";
        boundPlate = "";
        lastProvisionAttemptMs = 0;
        server.sendHeader("Location", "/setup");
        server.send(303);
    });
    server.on("/gps", HTTP_GET, sendGps);
    server.on("/identity", HTTP_POST, []() {
        const uint8_t poll[] = {0xb5, 0x62, 0x0a, 0x04, 0, 0, 0x0e, 0x34};
        identity = "";
        Serial1.write(poll, sizeof(poll));
        server.send(202, "text/plain", "Polling");
    });
    server.on("/identity", HTTP_GET, []() {
        server.sendHeader("Cache-Control", "no-store");
        server.send(identity.length() ? 200 : 204, "text/plain", identity);
    });
    server.on("/rate/5", HTTP_POST, []() { startRate(5); });
    server.on("/rate/1", HTTP_POST, []() { startRate(1); });
    server.begin();
}

void loop() {
    static uint32_t lastPoll = 0;
    uint32_t now = millis();

    if (now - lastPoll >= 2000) {
        // Read-only NAV-PVT poll. NMEA still works if the GPS RX wire is absent.
        const uint8_t poll[] = {0xb5, 0x62, 0x01, 0x07, 0, 0, 0x08, 0x19};
        Serial1.write(poll, sizeof(poll));
        lastPoll = now;
    }

    readGps();
    if (bootRatePending && epochCount >= 2 && millis() - lastEpochMs < 2500) {
        bootRatePending = false;
        beginRateChange(5);
    }
    serviceRate();
    server.handleClient();

    static bool wasWifiConnected = false;
    if (WiFi.status() != WL_CONNECTED) {
        if (wasWifiConnected) {
            wasWifiConnected = false;
            Serial.println("Wi-Fi disconnected.");
        }
        if (now - lastWifiReconnectMs >= 20000) {
            startStaWifi();
        }
        delay(1);
        return;
    }
    if (!wasWifiConnected) {
        wasWifiConnected = true;
        Serial.print("Wi-Fi connected! IP: ");
        Serial.println(WiFi.localIP());
    }

    if (!cfg.deviceKey.length()) {
        if (now - lastProvisionAttemptMs >= 5000) {
            lastProvisionAttemptMs = now;
            provisionDevice();
        }
        delay(1);
        return;
    }

    bool hasValidRmc = rmc.text[0] && (now - rmc.receivedAt < MAX_AGE_MS) && strstr(rmc.text, ",A,") != nullptr;
    uint32_t targetInterval = hasValidRmc ? cfg.pushIntervalMs : NO_FIX_HEARTBEAT_MS;
    if (now - lastPushMs >= targetInterval) {
        lastPushMs = now;
        pushTelemetry();
    }

    delay(1);
}
