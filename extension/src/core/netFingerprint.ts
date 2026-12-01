import type * as os from 'os';

export function fingerprint(ifaces: NodeJS.Dict<os.NetworkInterfaceInfo[]>): string {
  const parts: string[] = [];
  for (const [name, infos] of Object.entries(ifaces)) {
    for (const info of infos ?? []) {
      if (!info.internal) parts.push(`${name}|${info.address}`);
    }
  }
  return parts.sort().join(';');
}
