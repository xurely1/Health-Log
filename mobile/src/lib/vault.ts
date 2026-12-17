import CryptoJS from 'crypto-js';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

export type EncryptedPayload = {
  ciphertext: string;
  iv: string;
  tag: string;
};

type KeyParts = {
  encryption: CryptoJS.lib.WordArray;
  authentication: CryptoJS.lib.WordArray;
};

const iterations = 250000;
const vaultStorageKey = (userId: string) => 'healthlog_vault_key_v1_' + userId;

function splitKey(hexKey: string): KeyParts {
  const key = CryptoJS.enc.Hex.parse(hexKey);
  if (key.sigBytes !== 64) throw new Error('The private vault key is invalid.');
  return {
    encryption: CryptoJS.lib.WordArray.create(key.words.slice(0, 8), 32),
    authentication: CryptoJS.lib.WordArray.create(key.words.slice(8, 16), 32),
  };
}

function bytesToWordArray(bytes: Uint8Array): CryptoJS.lib.WordArray {
  const words: number[] = [];
  for (let i = 0; i < bytes.length; i += 4) {
    words.push(
      ((bytes[i] ?? 0) << 24) |
      ((bytes[i + 1] ?? 0) << 16) |
      ((bytes[i + 2] ?? 0) << 8) |
      (bytes[i + 3] ?? 0),
    );
  }
  return CryptoJS.lib.WordArray.create(words, bytes.length);
}

function equalConstantTime(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return mismatch === 0;
}

export function deriveVaultKey(userId: string, passphrase: string): string {
  if (passphrase.length < 12) {
    throw new Error('Use a private vault passphrase of at least 12 characters.');
  }
  const derived = CryptoJS.PBKDF2(passphrase, 'HealthLog private vault v1:' + userId, {
    keySize: 64 / 4,
    iterations,
    hasher: CryptoJS.algo.SHA256,
  });
  return derived.toString(CryptoJS.enc.Hex);
}

export async function getStoredVaultKey(userId: string): Promise<string | null> {
  return SecureStore.getItemAsync(vaultStorageKey(userId));
}

export async function storeVaultKey(userId: string, keyHex: string): Promise<void> {
  splitKey(keyHex);
  await SecureStore.setItemAsync(vaultStorageKey(userId), keyHex);
}

export async function clearVaultKey(userId: string): Promise<void> {
  await SecureStore.deleteItemAsync(vaultStorageKey(userId));
}

export async function encryptPayload<T>(
  userId: string,
  keyHex: string,
  context: string,
  value: T,
): Promise<EncryptedPayload> {
  const keys = splitKey(keyHex);
  const iv = bytesToWordArray(await Crypto.getRandomBytesAsync(16));
  const ivBase64 = iv.toString(CryptoJS.enc.Base64);
  const plain = CryptoJS.enc.Utf8.parse(JSON.stringify({ version: 1, context, value }));
  const encrypted = CryptoJS.AES.encrypt(plain, keys.encryption, {
    iv,
    mode: CryptoJS.mode.CBC,
    padding: CryptoJS.pad.Pkcs7,
  });
  const ciphertext = 'HLV1:' + encrypted.ciphertext.toString(CryptoJS.enc.Base64);
  const tag = CryptoJS.HmacSHA256(
    'healthlog-v1|' + userId + '|' + context + '|' + ivBase64 + '|' + ciphertext,
    keys.authentication,
  ).toString(CryptoJS.enc.Base64);
  return { ciphertext, iv: ivBase64, tag };
}

export function decryptPayload<T>(
  userId: string,
  keyHex: string,
  context: string,
  payload: EncryptedPayload,
): T {
  const keys = splitKey(keyHex);
  if (!payload.ciphertext.startsWith('HLV1:')) {
    throw new Error('This entry uses an older HealthLog encryption format.');
  }
  const expectedTag = CryptoJS.HmacSHA256(
    'healthlog-v1|' + userId + '|' + context + '|' + payload.iv + '|' + payload.ciphertext,
    keys.authentication,
  ).toString(CryptoJS.enc.Base64);

  if (!equalConstantTime(expectedTag, payload.tag)) {
    throw new Error('This private vault could not unlock the saved data. Check your recovery passphrase.');
  }

  const iv = CryptoJS.enc.Base64.parse(payload.iv);
  const ciphertext = CryptoJS.enc.Base64.parse(payload.ciphertext.slice(5));
  const params = CryptoJS.lib.CipherParams.create({ ciphertext });
  const decrypted = CryptoJS.AES.decrypt(params, keys.encryption, {
    iv,
    mode: CryptoJS.mode.CBC,
    padding: CryptoJS.pad.Pkcs7,
  });
  const json = CryptoJS.enc.Utf8.stringify(decrypted);
  if (!json) throw new Error('The private vault could not decrypt this entry.');
  const parsed = JSON.parse(json) as { version: number; context: string; value: T };
  if (parsed.version !== 1 || parsed.context !== context) {
    throw new Error('This saved entry uses an unsupported private-vault format.');
  }
  return parsed.value;
}


// Device-only Intimacy Journal key material.
// The random pepper is held in OS secure storage; the encrypted journal itself
// is kept only in local application storage and is never sent to Supabase.
const intimacyPepperKey = (userId: string) => 'healthlog_intimacy_pepper_v1_' + userId;

export async function getOrCreateIntimacyDeviceSecret(userId: string): Promise<string> {
  const storageKey = intimacyPepperKey(userId);
  const stored = await SecureStore.getItemAsync(storageKey);
  if (stored) {
    if (!/^[0-9a-f]{64}$/i.test(stored)) {
      throw new Error('The private journal device key is invalid. The local journal cannot be unlocked.');
    }
    return stored;
  }
  const secret = bytesToWordArray(await Crypto.getRandomBytesAsync(32)).toString(CryptoJS.enc.Hex);
  await SecureStore.setItemAsync(storageKey, secret);
  return secret;
}

export async function getIntimacyDeviceSecret(userId: string): Promise<string | null> {
  return SecureStore.getItemAsync(intimacyPepperKey(userId));
}

export async function clearIntimacyDeviceSecret(userId: string): Promise<void> {
  await SecureStore.deleteItemAsync(intimacyPepperKey(userId));
}

export async function createIntimacySalt(): Promise<string> {
  return bytesToWordArray(await Crypto.getRandomBytesAsync(16)).toString(CryptoJS.enc.Hex);
}

export function deriveIntimacyKey(userId: string, pin: string, salt: string, deviceSecret: string): string {
  if (!/^\\d{6}$/.test(pin)) {
    throw new Error('Use a 6-digit private journal PIN.');
  }
  if (!/^[0-9a-f]{32}$/i.test(salt) || !/^[0-9a-f]{64}$/i.test(deviceSecret)) {
    throw new Error('The private journal setup is incomplete.');
  }
  const derived = CryptoJS.PBKDF2(pin + '|' + deviceSecret, 'HealthLog private intimacy journal v1:' + userId + ':' + salt, {
    keySize: 64 / 4,
    iterations: 350000,
    hasher: CryptoJS.algo.SHA256,
  });
  return derived.toString(CryptoJS.enc.Hex);
}
