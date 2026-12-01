import * as net from 'net';
import type { Family, HttpGet } from './types';

const REQUEST_TIMEOUT_MS = 4000;

export function parseIp(raw: string, family: Family): string | null {
  const s = raw.trim();
  const ok = family === 'v4' ? net.isIPv4(s) : net.isIPv6(s);
  return ok ? s : null;
}

async function tryProvider(url: string, family: Family, get: HttpGet): Promise<string | null> {
  try {
    return parseIp(await get(url, REQUEST_TIMEOUT_MS), family);
  } catch {
    return null;
  }
}

export async function getIp(
  family: Family,
  providers: string[],
  get: HttpGet,
): Promise<{ ip: string; providerIndex: number } | null> {
  for (let i = 0; i < providers.length; i++) {
    const ip = await tryProvider(providers[i], family, get);
    if (ip) return { ip, providerIndex: i };
  }
  return null;
}

export async function confirmIp(
  family: Family,
  ip: string,
  providers: string[],
  excludeIndex: number,
  get: HttpGet,
): Promise<'same' | 'different' | 'unavailable'> {
  for (let i = 0; i < providers.length; i++) {
    if (i === excludeIndex) continue;
    const other = await tryProvider(providers[i], family, get);
    if (other) return other === ip ? 'same' : 'different';
  }
  return 'unavailable';
}
