import * as net from 'net';
import { lookupGeo } from './geo';
import type { AddrInfo, HttpGet } from './types';

const TIMEOUT_MS = 4000;

/** Parses a Cloudflare `/cdn-cgi/trace` page: `key=value` lines with `ip=` and `loc=`. */
export function parseTrace(raw: string): { ip: string; loc: string | null } | null {
  const fields = new Map<string, string>();
  for (const line of raw.split('\n')) {
    const i = line.indexOf('=');
    if (i > 0) fields.set(line.slice(0, i).trim(), line.slice(i + 1).trim());
  }
  const ip = fields.get('ip');
  if (!ip || !net.isIP(ip)) return null;
  const loc = fields.get('loc');
  return { ip, loc: loc && /^[A-Za-z]{2}$/.test(loc) ? loc.toUpperCase() : null };
}

/** The address a service sees for us, with the country code it reports as geo. */
export async function fetchProbe(url: string, get: HttpGet): Promise<AddrInfo | null> {
  try {
    const t = parseTrace(await get(url, TIMEOUT_MS));
    if (!t) return null;
    return { ip: t.ip, geo: { country: null, countryCode: t.loc, city: null } };
  } catch {
    return null;
  }
}

/** A bare domain ("https://chatgpt.com") means its Cloudflare trace page; an explicit path is kept. */
export function normalizeServiceUrl(raw: string): string {
  let s = raw.trim();
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(s)) s = `https://${s}`; // "chatgpt.com" → "https://chatgpt.com"
  try {
    const u = new URL(s);
    if (u.pathname === '/' || u.pathname === '') {
      u.pathname = '/cdn-cgi/trace';
      return u.toString();
    }
  } catch {
    // not a URL: leave it for validation to report
  }
  return s;
}

/** One-off check for the settings page: which IP (and where) the service sees right now. */
export async function checkServiceNow(url: string, get: HttpGet): Promise<{ ip: string; loc: string | null } | null> {
  const u = normalizeServiceUrl(url);
  if (!u.startsWith('https://')) return null;
  const seen = await fetchProbe(u, get);
  if (!seen) return null;
  const g = (await lookupGeo(seen.ip, get)) ?? seen.geo;
  return { ip: seen.ip, loc: [g?.countryCode, g?.city].filter(Boolean).join(' ') || null };
}
