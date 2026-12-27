import crypto from 'node:crypto';
import { config } from '../config.js';

const RESERVED_CODES = new Set([
  'admin',
  'api',
  'brand',
  'uploads',
  'design-assets',
  'vendor',
  'health',
  'login',
  'logout',
  's',
]);

const ALPHABET = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function resolveShortBaseUrl(req) {
  if (config.shortBaseUrl) return config.shortBaseUrl;
  if (req && typeof req.get === 'function') {
    const host = req.get('host');
    if (host) {
      const proto = req.protocol || 'http';
      return `${proto}://${host}`;
    }
  }
  return config.cmsBaseUrl;
}

export function buildShortUrl(code, req) {
  const base = resolveShortBaseUrl(req);
  return `${base}/s/${encodeURIComponent(code)}`;
}

export function sanitizeShortCode(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export function isReservedCode(code) {
  return RESERVED_CODES.has(String(code || '').toLowerCase());
}

export function generateShortCode(length = 6) {
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += ALPHABET[bytes[i] % ALPHABET.length];
  }
  return out;
}
