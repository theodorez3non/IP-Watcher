import * as net from 'net';
import { DEFAULT_PROBES } from './defaults';
import type { ProbeConfig } from './monitor';
import { normalizeServiceUrl } from './probes';
import type { DisplayOptions } from './statusView';

/** What the settings page edits: plain strings, exactly as typed. */
export interface SettingsDraft {
  display: DisplayOptions;
  services: { name: string; url: string; expectedIp: string; notify?: boolean }[];
  intervalSeconds: number;
  sound: boolean;
  nodeNames: { ip: string; name: string }[];
  /** Missing means on. */
  notifyMain?: boolean;
}

/** What gets written to the VS Code settings. */
export interface CleanSettings {
  display: DisplayOptions;
  services: ProbeConfig[];
  intervalSeconds: number;
  sound: boolean;
  nodeNames: Record<string, string>;
  notifyMain: boolean;
}

export const SERVICE_PRESETS: ProbeConfig[] = [
  ...DEFAULT_PROBES,
  { name: 'ChatGPT', url: 'https://chatgpt.com/cdn-cgi/trace' },
];

function isHttpsUrl(url: string): boolean {
  if (!url.startsWith('https://')) return false;
  try {
    return new URL(url).hostname.length > 0;
  } catch {
    return false;
  }
}

const t = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/** Errors are keyed like `services.2.url` so the page can show each one under its field. */
export function validateSettings(d: SettingsDraft): { value: CleanSettings | null; errors: Record<string, string> } {
  const errors: Record<string, string> = {};

  const services: ProbeConfig[] = [];
  const names = new Set<string>();
  d.services.forEach((s, i) => {
    const name = t(s.name);
    const url = normalizeServiceUrl(t(s.url));
    const expectedIp = t(s.expectedIp);
    if (!name && !url && !expectedIp) return; // an untouched new row
    if (!name) errors[`services.${i}.name`] = 'Укажите название';
    else if (names.has(name)) errors[`services.${i}.name`] = 'Такое название уже есть';
    if (name) names.add(name);
    if (!isHttpsUrl(url)) errors[`services.${i}.url`] = 'Нужен адрес https://…';
    if (expectedIp && !net.isIP(expectedIp)) errors[`services.${i}.expectedIp`] = 'Неверный IP-адрес';
    services.push({ name, url, ...(expectedIp ? { expectedIp } : {}), ...(s.notify === false ? { notify: false } : {}) });
  });

  if (!Number.isInteger(d.intervalSeconds) || d.intervalSeconds < 5 || d.intervalSeconds > 300) {
    errors.intervalSeconds = 'От 5 до 300 секунд';
  }

  const nodeNames: Record<string, string> = {};
  d.nodeNames.forEach((n, i) => {
    const ip = t(n.ip);
    const name = t(n.name);
    if (!ip && !name) return;
    if (!net.isIP(ip)) errors[`nodeNames.${i}.ip`] = 'Неверный IP-адрес';
    else if (ip in nodeNames) errors[`nodeNames.${i}.ip`] = 'Этот IP уже есть';
    if (!name) errors[`nodeNames.${i}.name`] = 'Укажите имя';
    if (net.isIP(ip) && !(ip in nodeNames)) nodeNames[ip] = name;
  });

  if (Object.keys(errors).length > 0) return { value: null, errors };
  return {
    value: { display: { ...d.display }, services, intervalSeconds: d.intervalSeconds, sound: d.sound, nodeNames, notifyMain: d.notifyMain !== false },
    errors,
  };
}

/** Reads `ipWatch.services` as stored; broken or duplicate entries are skipped. */
export function readServices(raw: unknown): ProbeConfig[] {
  if (!Array.isArray(raw)) return DEFAULT_PROBES.map((p) => ({ ...p }));
  const out: ProbeConfig[] = [];
  const names = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const name = t((item as Record<string, unknown>).name);
    const url = normalizeServiceUrl(t((item as Record<string, unknown>).url));
    const expectedIp = t((item as Record<string, unknown>).expectedIp);
    if (!name || names.has(name) || !isHttpsUrl(url)) continue;
    names.add(name);
    const muted = (item as Record<string, unknown>).notify === false;
    out.push({ name, url, ...(net.isIP(expectedIp) ? { expectedIp } : {}), ...(muted ? { notify: false } : {}) });
  }
  return out;
}

/** Returns a copy of the list with one service's expected IP replaced. */
export function setExpectedIp(services: ProbeConfig[], name: string, ip: string): ProbeConfig[] {
  return services.map((s) => (s.name === name ? { ...s, expectedIp: ip } : { ...s }));
}

export function toDraft(c: CleanSettings): SettingsDraft {
  return {
    display: { ...c.display },
    services: c.services.map((s) => ({ name: s.name, url: s.url, expectedIp: s.expectedIp ?? '', notify: s.notify !== false })),
    intervalSeconds: c.intervalSeconds,
    sound: c.sound,
    nodeNames: Object.entries(c.nodeNames).map(([ip, name]) => ({ ip, name })),
    notifyMain: c.notifyMain,
  };
}
