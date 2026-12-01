import * as net from 'net';
import { classify } from './classify';
import { lookupGeo } from './geo';
import { fetchProbe } from './probes';
import { confirmIp, getIp } from './providers';
import { appendHistory } from './store';
import type { StateStore } from './store';
import type {
  AddrInfo, Change, Family, HistoryEntry, HttpGet, NodeNames, PersistedState, Snapshot, Status,
} from './types';

export type CheckReason = 'timer' | 'network' | 'wake' | 'manual' | 'recheck';

export interface ProbeConfig {
  name: string;
  url: string;
  /** If set, any other address is an alarm (even on the first check); otherwise the first seen address is the baseline. */
  expectedIp?: string;
  /** "Включить уведомления" for this service; only an explicit false mutes it. */
  notify?: boolean;
}

export interface MonitorDeps {
  get: HttpGet;
  store: StateStore;
  now(): number;
  config(): {
    ipv4Providers: string[];
    ipv6Providers: string[];
    nodeNames: NodeNames;
    /** Services whose own "what is my IP" page tells us the address they see. */
    probes?: ProbeConfig[];
  };
}

export interface CheckResult {
  state: PersistedState;
  newChanges: Change[];
  recheckInMs: number | null;
}

const RECHECK_MS = 2000;
const MAX_DISAGREEMENTS = 2;
const V6_MISSING_LIMIT = 3;
const FAMILIES: Family[] = ['v4', 'v6'];

export class Monitor {
  constructor(private readonly deps: MonitorDeps) {}

  /**
   * Two phases. First everything that needs the network is gathered, without touching saved state.
   * Then the freshest saved state is loaded, updated and saved in one synchronous step, so an "accept"
   * made while the network requests were running is never overwritten.
   */
  async check(_reason: CheckReason): Promise<CheckResult> {
    const { get, store } = this.deps;
    const cfg = this.deps.config();
    const pre = store.load(); // only to decide what to look up; never saved
    const now = this.deps.now();

    const r4 = await getIp('v4', cfg.ipv4Providers, get);
    const r6 = await getIp('v6', cfg.ipv6Providers, get);
    if (!r4 && !r6) {
      return this.commit((state) => {
        state.status = 'offline';
        return { newChanges: [], recheckInMs: null };
      });
    }

    // a different IPv4 is confirmed by a second provider before it can raise an alarm
    const v4Differs = (s: PersistedState) => s.baseline !== null && (r4?.ip ?? null) !== (s.baseline.v4?.ip ?? null);
    const v4AlreadyPending = (s: PersistedState) =>
      s.pending.some((p) => !p.probe && p.family === 'v4' && (p.to?.ip ?? null) === (r4?.ip ?? null));
    if (r4 && v4Differs(pre) && !v4AlreadyPending(pre)) {
      const verdict = await confirmIp('v4', r4.ip, cfg.ipv4Providers, r4.providerIndex, get);
      if (verdict === 'different' && pre.disagreements < MAX_DISAGREEMENTS) {
        return this.commit((state) => {
          state.disagreements += 1;
          return { newChanges: [], recheckInMs: RECHECK_MS };
        });
      }
    }

    const lastSeenV6 = (s: PersistedState) => s.current?.v6?.ip ?? s.baseline?.v6?.ip ?? null;
    const looked = await this.snapshotOf({ v4: r4?.ip ?? null, v6: r6?.ip ?? lastSeenV6(pre) }, pre, now);
    const probes = cfg.probes ?? [];
    const probeSeen = await Promise.all(probes.map((p) => this.probeWithCity(p, pre)));

    return this.commit((state) => {
      state.disagreements = 0;

      let v6ip = r6?.ip ?? null;
      const lastV6 = lastSeenV6(state);
      if (v6ip === null && lastV6 !== null) {
        // a single failed IPv6 lookup is not a change; only report it after several in a row
        state.v6Missing += 1;
        if (state.v6Missing < V6_MISSING_LIMIT) v6ip = lastV6;
      } else {
        state.v6Missing = 0;
      }
      const observed: Record<Family, string | null> = { v4: r4?.ip ?? null, v6: v6ip };
      const addr = (family: Family): AddrInfo | null => {
        const ip = observed[family];
        if (ip === null) return null;
        if (looked[family]?.ip === ip) return looked[family];
        return [state.current?.[family], state.baseline?.[family]].find((a) => a?.ip === ip) ?? { ip, geo: null };
      };
      const current: Snapshot = { v4: addr('v4'), v6: addr('v6'), at: now };

      if (state.baseline === null) {
        state.baseline = current;
        state.current = current;
        const pr = this.applyProbes(state, cfg, now, probeSeen);
        state.pending = pr.pending;
        state.history = appendHistory(state.history, pr.fresh.map((c): HistoryEntry => ({ ...c, accepted: false })));
        state.status = statusOf(pr.pending);
        return { newChanges: pr.fresh, recheckInMs: null };
      }

      const baseline = state.baseline;
      const newChanges: Change[] = [];
      const pending: Change[] = [];
      for (const family of FAMILIES) {
        const from = baseline[family];
        const to = current[family];
        if ((to?.ip ?? null) === (from?.ip ?? null)) continue;
        const existing = state.pending.find((p) => !p.probe && p.family === family);
        if (existing && (existing.to?.ip ?? null) === (to?.ip ?? null)) {
          pending.push(existing);
          continue;
        }
        const change: Change = { family, from, to, ...classify(family, from, to, cfg.nodeNames), at: now };
        pending.push(change);
        newChanges.push(change);
      }

      const pr = this.applyProbes(state, cfg, now, probeSeen);
      pending.push(...pr.pending);
      newChanges.push(...pr.fresh);

      state.current = current;
      state.pending = pending;
      state.history = appendHistory(state.history, newChanges.map((c): HistoryEntry => ({ ...c, accepted: false })));
      state.status = statusOf(pending);
      return { newChanges, recheckInMs: null };
    });
  }

  /** Loads the freshest state, applies `update` synchronously and saves it. */
  private commit(update: (state: PersistedState) => Omit<CheckResult, 'state'>): CheckResult {
    const state = this.deps.store.load();
    const result = update(state);
    this.deps.store.save(state);
    return { state, ...result };
  }

  accept(): PersistedState {
    const state = this.deps.store.load();
    state.baseline = state.current;
    const pinned = this.pinnedNames();
    for (const [name, entry] of Object.entries(state.probes)) if (!pinned.has(name)) entry.baseline = entry.current;
    state.pending = [];
    state.history = state.history.map((h) => ({ ...h, accepted: true }));
    state.disagreements = 0;
    state.status = 'ok';
    this.deps.store.save(state);
    return state;
  }

  /**
   * True while the service's expected IP differs from the change's new address: then only updating the
   * expected IP (which the UI does on "accept") can make the new address right.
   */
  isPinned(change: Change): boolean {
    if (change.probe === undefined) return false;
    const expected = (this.deps.config().probes ?? []).find((p) => p.name === change.probe)?.expectedIp;
    return expected !== undefined && expected !== change.to?.ip;
  }

  private pinnedNames(): Set<string> {
    return new Set((this.deps.config().probes ?? []).filter((p) => p.expectedIp).map((p) => p.name));
  }

  /** Accepts one shown change; refuses if the address has moved on since it was shown. */
  acceptChange(change: Change): boolean {
    if (this.isPinned(change)) return false;
    const state = this.deps.store.load();
    const same = (x: Change) => (change.probe ? x.probe === change.probe : !x.probe && x.family === change.family);
    const p = state.pending.find(same);
    if (!p || (p.to?.ip ?? null) !== (change.to?.ip ?? null)) return false;
    if (change.probe) {
      const entry = state.probes[change.probe];
      if (!entry) return false;
      entry.baseline = entry.current;
    } else {
      if (state.baseline === null) return false;
      state.baseline = { ...state.baseline, [change.family]: state.current?.[change.family] ?? null };
    }
    state.pending = state.pending.filter((x) => !same(x));
    state.history = state.history.map((h) => (same(h) ? { ...h, accepted: true } : h));
    state.status = statusOf(state.pending);
    this.deps.store.save(state);
    return true;
  }

  /** Applies what every probe service reported (fetched beforehand) to `state.probes`, synchronously. */
  private applyProbes(
    state: PersistedState,
    cfg: ReturnType<MonitorDeps['config']>,
    now: number,
    seenList: (AddrInfo | null)[],
  ): { pending: Change[]; fresh: Change[] } {
    const probes = cfg.probes ?? [];
    const pending: Change[] = [];
    const fresh: Change[] = [];
    const next: PersistedState['probes'] = {};
    probes.forEach((p, i) => {
      const seen = seenList[i];
      const entry = state.probes[p.name] ?? { baseline: null, current: null };
      next[p.name] = entry;
      if (p.expectedIp) {
        if (entry.baseline?.ip !== p.expectedIp) entry.baseline = { ip: p.expectedIp, geo: null };
        entry.expected = p.expectedIp;
      } else if (entry.expected) {
        entry.baseline = null; // the expectation was removed: learn the address again
        entry.expected = undefined;
      }
      const existing = state.pending.find((x) => x.probe === p.name);
      if (!seen) {
        if (existing) pending.push(existing); // no answer is no news: keep what is already pending
        return;
      }
      entry.baseline ??= seen;
      entry.current = seen;
      if (seen.ip === entry.baseline.ip) return;
      if (existing && existing.to?.ip === seen.ip) {
        pending.push(existing);
        return;
      }
      const family: Family = net.isIPv6(seen.ip) ? 'v6' : 'v4';
      const change: Change = {
        family, from: entry.baseline, to: seen, ...classify(family, entry.baseline, seen, cfg.nodeNames), at: now, probe: p.name,
      };
      pending.push(change);
      fresh.push(change);
    });
    state.probes = next;
    return { pending, fresh };
  }

  /**
   * The service's trace page only knows the country, so the city comes from the same geo lookup as the
   * main IP, once per new address. If the lookup fails, the country from the service is kept.
   */
  private async probeWithCity(p: ProbeConfig, state: PersistedState): Promise<AddrInfo | null> {
    const seen = await fetchProbe(p.url, this.deps.get);
    if (!seen) return null;
    const prev = state.probes[p.name];
    const looked = (a: AddrInfo | null | undefined) =>
      a && a.ip === seen.ip && a.geo && (a.geo.city !== null || a.geo.country !== null);
    const known = [prev?.current, prev?.baseline].find(looked);
    if (known) return known;
    const geo = await lookupGeo(seen.ip, this.deps.get);
    return geo ? { ip: seen.ip, geo } : seen;
  }

  private async snapshotOf(observed: Record<Family, string | null>, state: PersistedState, now: number): Promise<Snapshot> {
    const known = [state.current, state.baseline];
    const build = async (family: Family): Promise<AddrInfo | null> => {
      const ip = observed[family];
      if (ip === null) return null;
      for (const snap of known) {
        const a = snap?.[family];
        if (a && a.ip === ip && a.geo) return a;
      }
      return { ip, geo: await lookupGeo(ip, this.deps.get) };
    };
    return { v4: await build('v4'), v6: await build('v6'), at: now };
  }
}

function statusOf(pending: Change[]): Status {
  if (pending.some((p) => p.severity === 'critical')) return 'critical';
  return pending.length > 0 ? 'warning' : 'ok';
}
