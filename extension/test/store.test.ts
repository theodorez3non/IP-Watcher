import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { FileStateStore, MemoryStateStore, appendHistory } from '../src/core/store';
import { EMPTY_STATE } from '../src/core/types';
import type { HistoryEntry, PersistedState } from '../src/core/types';

function tmpFile(): string {
  return path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ipwatch-')), 'sub', 'state.json');
}

function entry(n: number): HistoryEntry {
  return { family: 'v4', from: null, to: { ip: `10.0.0.${n}`, geo: null }, severity: 'warning', vpnOffSuspected: false, at: n, accepted: false };
}

describe('FileStateStore', () => {
  test('load without a file returns the empty state', () => {
    expect(new FileStateStore(tmpFile()).load()).toEqual(EMPTY_STATE);
  });

  test('save then load returns the same state, creating the folder', () => {
    const store = new FileStateStore(tmpFile());
    const s: PersistedState = { ...EMPTY_STATE, status: 'ok', disagreements: 1 };
    store.save(s);
    expect(store.load()).toEqual(s);
  });

  test('a corrupt file returns the empty state', () => {
    const file = tmpFile();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '{broken');
    expect(new FileStateStore(file).load()).toEqual(EMPTY_STATE);
  });

  test('load returns a copy, not the shared EMPTY_STATE object', () => {
    const s = new FileStateStore(tmpFile()).load();
    s.history.push(entry(1));
    expect(EMPTY_STATE.history).toHaveLength(0);
  });
});

describe('MemoryStateStore', () => {
  test('keeps what was saved', () => {
    const store = new MemoryStateStore();
    store.save({ ...EMPTY_STATE, status: 'offline' });
    expect(store.load().status).toBe('offline');
  });
});

describe('appendHistory', () => {
  test('keeps only the last 200 entries', () => {
    const old = Array.from({ length: 199 }, (_, i) => entry(i));
    const added = Array.from({ length: 5 }, (_, i) => entry(1000 + i));
    const result = appendHistory(old, added);
    expect(result).toHaveLength(200);
    expect(result[199]).toEqual(added[4]);
  });
});
