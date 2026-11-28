import crypto from 'node:crypto';
import type {
  GpsDeviceRecord,
  MdvrDeviceRecord,
} from '../../src/types/hardware';

const RAW_MASTER_KEY =
  process.env.MASTER_ENCRYPTION_KEY ||
  process.env.JWT_SECRET ||
  'perovin-lal-dev-master-key-change-in-production';

const RAW_STREAM_SECRET =
  process.env.STREAM_SIGNING_SECRET ||
  process.env.JWT_SECRET ||
  'perovin-lal-stream-signing-secret-change-in-prod';

const DEFAULT_DEV_PROVISION_KEY = 'perovin-fleet-provision-2026';

export function getFleetProvisionKey(): string {
  return (process.env.FLEET_PROVISION_KEY || DEFAULT_DEV_PROVISION_KEY).trim();
}

export function verifyFleetProvisionKey(presentedKey: string): boolean {
  const clean = presentedKey.trim();
  const expected = getFleetProvisionKey();
  if (!clean || !expected) return false;
  const a = crypto.createHash('sha256').update(clean).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

if (
  process.env.NODE_ENV === 'production' &&
  (!process.env.MASTER_ENCRYPTION_KEY || !process.env.STREAM_SIGNING_SECRET)
) {
  console.warn(
    '[SECURITY WARNING] MASTER_ENCRYPTION_KEY or STREAM_SIGNING_SECRET is not set in production environment!'
  );
}
if (process.env.NODE_ENV === 'production' && !process.env.FLEET_PROVISION_KEY) {
  console.warn(
    '[SECURITY WARNING] FLEET_PROVISION_KEY is not set in production environment!'
  );
}

const AES_KEY = crypto.scryptSync(RAW_MASTER_KEY, 'perovin-aes-salt-v1', 32);

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function generateDeviceSecret(): {
  plainSecret: string;
  secretHash: string;
  last4: string;
} {
  const plainSecret = `pk_dev_${crypto.randomBytes(24).toString('base64url')}`;
  return {
    plainSecret,
    secretHash: hashDeviceSecret(plainSecret),
    last4: plainSecret.slice(-4),
  };
}

export function hashDeviceSecret(secret: string): string {
  return crypto.createHash('sha256').update(secret).digest('hex');
}

export function verifyDeviceSecret(
  presentedSecret: string,
  expectedHash: string
): boolean {
  if (!presentedSecret || !expectedHash) return false;
  const presentedBuf = Buffer.from(hashDeviceSecret(presentedSecret), 'hex');
  const expectedBuf = Buffer.from(expectedHash, 'hex');
  if (presentedBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(presentedBuf, expectedBuf);
}

export function verifyHmacSignature(
  payloadString: string,
  signatureHex: string,
  secret: string
): boolean {
  if (!signatureHex || !secret) return false;
  const expected = crypto
    .createHmac('sha256', secret)
    .update(payloadString)
    .digest('hex');
  const a = Buffer.from(signatureHex, 'hex');
  const b = Buffer.from(expected, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function encryptSecret(plaintext: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', AES_KEY, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSecret(cipherBlob: string): string | null {
  try {
    const [ivHex, tagHex, encHex] = cipherBlob.split(':');
    if (!ivHex || !tagHex || !encHex) return null;
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      AES_KEY,
      Buffer.from(ivHex, 'hex')
    );
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const dec = Buffer.concat([
      decipher.update(Buffer.from(encHex, 'hex')),
      decipher.final(),
    ]);
    return dec.toString('utf8');
  } catch {
    return null;
  }
}

export interface StreamTokenPayload {
  jti: string;
  sessionId: string;
  userId: string;
  userEmail: string;
  vehicleId: string;
  mdvrId: string;
  channelNumber: 1 | 2 | 3 | 4;
  quality: 'main' | 'sub';
  exp: number; // epoch ms
}

export function signStreamToken(
  payload: Omit<StreamTokenPayload, 'exp' | 'jti'>,
  ttlSeconds = 90
): { token: string; jti: string; expiresAt: number } {
  const jti = crypto.randomUUID();
  const expiresAt = Date.now() + Math.max(15, ttlSeconds) * 1000;
  const fullPayload: StreamTokenPayload = {
    ...payload,
    jti,
    exp: expiresAt,
  };
  const body = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', RAW_STREAM_SECRET)
    .update(body)
    .digest('base64url');
  return { token: `${body}.${sig}`, jti, expiresAt };
}

export function verifyStreamToken(token: string): StreamTokenPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [body, sig] = parts;
    const expectedSig = crypto
      .createHmac('sha256', RAW_STREAM_SECRET)
      .update(body)
      .digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

    const decoded = JSON.parse(
      Buffer.from(body, 'base64url').toString('utf8')
    ) as StreamTokenPayload;
    if (!decoded || typeof decoded.exp !== 'number' || Date.now() > decoded.exp) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export interface InternalGpsDeviceRecord extends GpsDeviceRecord {
  authSecretHash: string;
}

export interface InternalMdvrDeviceRecord extends MdvrDeviceRecord {
  encryptedCredentials: string | null;
}

export function redactGpsDevice(
  device: InternalGpsDeviceRecord
): GpsDeviceRecord {
  const { authSecretHash: _secretHash, ...publicFields } = device;
  return publicFields;
}

export function redactMdvrDevice(
  device: InternalMdvrDeviceRecord
): MdvrDeviceRecord {
  const { encryptedCredentials: _encrypted, ...publicFields } = device;
  return {
    ...publicFields,
    hasCredentials: Boolean(_encrypted),
  };
}
