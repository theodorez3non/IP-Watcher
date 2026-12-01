import type { Geo, HttpGet } from './types';

const TIMEOUT_MS = 4000;

function str(v: unknown): string | null {
  return typeof v === 'string' && v.length > 0 ? v : null;
}

async function fromIpwho(ip: string, get: HttpGet): Promise<Geo | null> {
  const j = JSON.parse(await get(`https://ipwho.is/${ip}`, TIMEOUT_MS));
  if (j?.success !== true) return null;
  return { country: str(j.country), countryCode: str(j.country_code), city: str(j.city) };
}

async function fromIpinfo(ip: string, get: HttpGet): Promise<Geo | null> {
  const j = JSON.parse(await get(`https://ipinfo.io/${ip}/json`, TIMEOUT_MS));
  const countryCode = str(j?.country);
  if (!countryCode) return null;
  return { country: null, countryCode, city: str(j.city) };
}

export async function lookupGeo(ip: string, get: HttpGet): Promise<Geo | null> {
  for (const source of [fromIpwho, fromIpinfo]) {
    try {
      const g = await source(ip, get);
      if (g) return g;
    } catch {
      // try the next service
    }
  }
  return null;
}
