export type Family = 'v4' | 'v6';
export interface Geo { country: string | null; countryCode: string | null; city: string | null; }
export interface AddrInfo { ip: string; geo: Geo | null; }
export interface Snapshot { v4: AddrInfo | null; v6: AddrInfo | null; at: number; }
export type Severity = 'critical' | 'warning';
export type Status = 'ok' | 'warning' | 'critical' | 'offline' | 'checking';
export interface Change {
  family: Family;
  from: AddrInfo | null;
  to: AddrInfo | null;
  severity: Severity;
  vpnOffSuspected: boolean;
  at: number;
  /** Set when the change was seen by a probe target (e.g. "Claude") rather than by the main IP check. */
  probe?: string;
}
export interface HistoryEntry extends Change { accepted: boolean; }
export interface PersistedState {
  baseline: Snapshot | null;
  current: Snapshot | null;
  status: Status;
  pending: Change[];
  history: HistoryEntry[];
  disagreements: number;
  /** Consecutive checks in which a known IPv6 address could not be determined. */
  v6Missing: number;
  /** Address each probe target sees for us, with its accepted baseline. */
  probes: Record<string, { baseline: AddrInfo | null; current: AddrInfo | null; /** set while the baseline is pinned to an expected IP */ expected?: string }>;
}
export type HttpGet = (url: string, timeoutMs: number) => Promise<string>;
export type NodeNames = Record<string, string>;
export const EMPTY_STATE: PersistedState = {
  baseline: null, current: null, status: 'checking', pending: [], history: [], disagreements: 0, v6Missing: 0, probes: {},
};
