import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import CryptoJS from 'crypto-js';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = 'https://zzhqjwzruhknmpbcepfj.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_1IhuBVSWZFM-FfLFBPAN2Q_9BZw4jFg';

const keyName = (key: string) => 'healthlog.session.key.v1.' + key;

type SessionKeys = {
  encryption: CryptoJS.lib.WordArray;
  authentication: CryptoJS.lib.WordArray;
};

async function getSessionKeys(key: string, create: boolean): Promise<SessionKeys | null> {
  const storageKey = keyName(key);
  let raw = await SecureStore.getItemAsync(storageKey);
  if (!raw && !create) return null;
  if (!raw) {
    const bytes = await Crypto.getRandomBytesAsync(64);
    const words: number[] = [];
    for (let i = 0; i < bytes.length; i += 4) {
      words.push(
        ((bytes[i] ?? 0) << 24) |
        ((bytes[i + 1] ?? 0) << 16) |
        ((bytes[i + 2] ?? 0) << 8) |
        (bytes[i + 3] ?? 0),
      );
    }
    raw = CryptoJS.enc.Base64.stringify(CryptoJS.lib.WordArray.create(words, bytes.length));
    await SecureStore.setItemAsync(storageKey, raw);
  }
  const master = CryptoJS.enc.Base64.parse(raw);
  if (master.sigBytes !== 64) throw new Error('Stored sign-in encryption key is invalid.');
  return {
    encryption: CryptoJS.lib.WordArray.create(master.words.slice(0, 8), 32),
    authentication: CryptoJS.lib.WordArray.create(master.words.slice(8, 16), 32),
  };
}

const encryptedSessionStorage = {
  async getItem(key: string): Promise<string | null> {
    const stored = await AsyncStorage.getItem(key);
    if (!stored) return null;
    const parsed = JSON.parse(stored) as { version?: number; iv?: string; ciphertext?: string; tag?: string };
    if (parsed.version !== 1 || !parsed.iv || !parsed.ciphertext || !parsed.tag) return null;
    const keys = await getSessionKeys(key, false);
    if (!keys) return null;
    const expected = CryptoJS.HmacSHA256(
      key + '|' + parsed.iv + '|' + parsed.ciphertext,
      keys.authentication,
    ).toString(CryptoJS.enc.Base64);
    if (expected.length !== parsed.tag.length) throw new Error('Stored sign-in session failed integrity verification.');
    let diff = 0;
    for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ parsed.tag.charCodeAt(i);
    if (diff !== 0) throw new Error('Stored sign-in session failed integrity verification.');
    const plain = CryptoJS.AES.decrypt(parsed.ciphertext, keys.encryption, {
      iv: CryptoJS.enc.Base64.parse(parsed.iv),
      mode: CryptoJS.mode.CBC,
      padding: CryptoJS.pad.Pkcs7,
    });
    const value = CryptoJS.enc.Utf8.stringify(plain);
    if (!value) throw new Error('Stored sign-in session could not be decrypted.');
    return value;
  },

  async setItem(key: string, value: string): Promise<void> {
    const keys = await getSessionKeys(key, true);
    if (!keys) throw new Error('Could not create secure session storage key.');
    const bytes = await Crypto.getRandomBytesAsync(16);
    const words: number[] = [];
    for (let i = 0; i < bytes.length; i += 4) {
      words.push(
        ((bytes[i] ?? 0) << 24) |
        ((bytes[i + 1] ?? 0) << 16) |
        ((bytes[i + 2] ?? 0) << 8) |
        (bytes[i + 3] ?? 0),
      );
    }
    const iv = CryptoJS.lib.WordArray.create(words, bytes.length);
    const ciphertext = CryptoJS.AES.encrypt(value, keys.encryption, {
      iv,
      mode: CryptoJS.mode.CBC,
      padding: CryptoJS.pad.Pkcs7,
    }).ciphertext.toString(CryptoJS.enc.Base64);
    const ivBase64 = iv.toString(CryptoJS.enc.Base64);
    const tag = CryptoJS.HmacSHA256(
      key + '|' + ivBase64 + '|' + ciphertext,
      keys.authentication,
    ).toString(CryptoJS.enc.Base64);
    await AsyncStorage.setItem(key, JSON.stringify({ version: 1, iv: ivBase64, ciphertext, tag }));
  },

  async removeItem(key: string): Promise<void> {
    await AsyncStorage.removeItem(key);
    await SecureStore.deleteItemAsync(keyName(key));
  },
};

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    storage: encryptedSessionStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});
