import * as https from 'https';
import { withDeadline } from './deadline';
import type { HttpGet } from './types';

const MAX_BODY_BYTES = 4096;

function request(url: string, timeoutMs: number, signal: AbortSignal): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const req = https.get(url, { timeout: timeoutMs, signal, headers: { 'User-Agent': 'ip-watch' } }, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error(`HTTP ${res.statusCode}`));
        return;
      }
      const chunks: Buffer[] = [];
      let size = 0;
      res.on('data', (c: Buffer) => {
        size += c.length;
        if (size > MAX_BODY_BYTES) {
          req.destroy(new Error('response too large'));
          return;
        }
        chunks.push(c);
      });
      res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
  });
}

/** `timeoutMs` is a hard deadline for the whole request, not just socket idle time. */
export const nodeHttpGet: HttpGet = (url, timeoutMs) => {
  const ctl = new AbortController();
  return withDeadline(request(url, timeoutMs, ctl.signal), timeoutMs, () => ctl.abort());
};
