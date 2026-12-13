import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface SecretMetadata {
  provider: string;
  configured: boolean;
  maskedHint: string;
  accountLabel?: string;
  authMode: 'api_key' | 'oauth2' | 'webhook';
  updatedAt: string;
}

interface StoredCipherRecord {
  iv: string;
  tag: string;
  ciphertext: string;
  maskedHint: string;
  accountLabel?: string;
  authMode: 'api_key' | 'oauth2' | 'webhook';
  updatedAt: string;
}

type VaultStore = Record<string, Record<string, StoredCipherRecord>>;

const VAULT_FILE = path.resolve(process.cwd(), '.flowx-vault.json');
const KEY_FILE = path.resolve(process.cwd(), '.flowx-vault.key');

const globalVault = globalThis as typeof globalThis & {
  __flowxMasterKey?: Buffer;
  __flowxVaultCache?: VaultStore;
};

function getMasterKey(): Buffer {
  if (globalVault.__flowxMasterKey) {
    return globalVault.__flowxMasterKey;
  }
  const envKey = process.env['FLOWX_VAULT_SECRET'];
  if (envKey && envKey.trim().length >= 16) {
    globalVault.__flowxMasterKey = crypto.createHash('sha256').update(envKey.trim(), 'utf8').digest();
    return globalVault.__flowxMasterKey;
  }
  try {
    if (fs.existsSync(KEY_FILE)) {
      const hex = fs.readFileSync(KEY_FILE, 'utf8').trim();
      if (/^[a-f0-9]{64}$/i.test(hex)) {
        globalVault.__flowxMasterKey = Buffer.from(hex, 'hex');
        return globalVault.__flowxMasterKey;
      }
    }
    const generated = crypto.randomBytes(32);
    fs.writeFileSync(KEY_FILE, generated.toString('hex'), { mode: 0o600 });
    globalVault.__flowxMasterKey = generated;
    return generated;
  } catch {
    globalVault.__flowxMasterKey = crypto.randomBytes(32);
    return globalVault.__flowxMasterKey;
  }
}

function loadVault(): VaultStore {
  if (globalVault.__flowxVaultCache) {
    return globalVault.__flowxVaultCache;
  }
  try {
    if (fs.existsSync(VAULT_FILE)) {
      const raw = fs.readFileSync(VAULT_FILE, 'utf8');
      const parsed = JSON.parse(raw) as VaultStore;
      if (parsed && typeof parsed === 'object') {
        globalVault.__flowxVaultCache = parsed;
        return parsed;
      }
    }
  } catch {
    // Start fresh if vault file is unreadable
  }
  globalVault.__flowxVaultCache = {};
  return globalVault.__flowxVaultCache;
}

function persistVault(store: VaultStore): void {
  globalVault.__flowxVaultCache = store;
  try {
    fs.writeFileSync(VAULT_FILE, JSON.stringify(store, null, 2), { mode: 0o600 });
  } catch (err) {
    console.error('Vault write warning:', err);
  }
}

function maskSecret(secretText: string): string {
  const clean = secretText.trim();
  if (clean.length <= 4) return '••••';
  return `••••${clean.slice(-4)}`;
}

export function saveUserSecret(
  uid: string,
  provider: string,
  payload: Record<string, string>,
  options: { authMode: 'api_key' | 'oauth2' | 'webhook'; accountLabel?: string; primarySecretField?: string }
): SecretMetadata {
  const store = loadVault();
  const userBucket = (store[uid] ??= {});
  const key = getMasterKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = JSON.stringify(payload);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  const primaryVal =
    (options.primarySecretField && payload[options.primarySecretField]) ||
    payload['apiKey'] ||
    payload['accessToken'] ||
    payload['botToken'] ||
    payload['webhookUrl'] ||
    Object.values(payload)[0] ||
    '';

  const now = new Date().toISOString();
  const record: StoredCipherRecord = {
    iv: iv.toString('hex'),
    tag: tag.toString('hex'),
    ciphertext: encrypted.toString('hex'),
    maskedHint: maskSecret(primaryVal),
    accountLabel: options.accountLabel,
    authMode: options.authMode,
    updatedAt: now,
  };
  userBucket[provider] = record;
  persistVault(store);

  return {
    provider,
    configured: true,
    maskedHint: record.maskedHint,
    accountLabel: record.accountLabel,
    authMode: record.authMode,
    updatedAt: record.updatedAt,
  };
}

export function getUserSecret(uid: string, provider: string): Record<string, string> | null {
  const store = loadVault();
  const record = store[uid]?.[provider];
  if (!record) return null;
  try {
    const key = getMasterKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(record.iv, 'hex'));
    decipher.setAuthTag(Buffer.from(record.tag, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(record.ciphertext, 'hex')),
      decipher.final(),
    ]);
    return JSON.parse(decrypted.toString('utf8')) as Record<string, string>;
  } catch {
    return null;
  }
}

export function deleteUserSecret(uid: string, provider: string): boolean {
  const store = loadVault();
  if (!store[uid]?.[provider]) return false;
  delete store[uid][provider];
  persistVault(store);
  return true;
}

export function listUserSecrets(uid: string): SecretMetadata[] {
  const store = loadVault();
  const bucket = store[uid] ?? {};
  return Object.entries(bucket).map(([provider, record]) => ({
    provider,
    configured: true,
    maskedHint: record.maskedHint,
    accountLabel: record.accountLabel,
    authMode: record.authMode,
    updatedAt: record.updatedAt,
  }));
}
