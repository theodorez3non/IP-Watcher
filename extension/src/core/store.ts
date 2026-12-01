import * as fs from 'fs';
import * as path from 'path';
import { EMPTY_STATE } from './types';
import type { HistoryEntry, PersistedState } from './types';

const MAX_HISTORY = 200;

export interface StateStore {
  load(): PersistedState;
  save(s: PersistedState): void;
}

function emptyCopy(): PersistedState {
  return structuredClone(EMPTY_STATE);
}

export class FileStateStore implements StateStore {
  constructor(private readonly filePath: string) {}

  load(): PersistedState {
    let raw: string;
    try {
      raw = fs.readFileSync(this.filePath, 'utf8');
    } catch (e) {
      // Only "file does not exist" means an empty state; any other read error must not reset the baseline.
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return emptyCopy();
      throw e;
    }
    try {
      return { ...emptyCopy(), ...JSON.parse(raw) };
    } catch {
      return emptyCopy();
    }
  }

  save(s: PersistedState): void {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const tmp = `${this.filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(s));
    fs.renameSync(tmp, this.filePath);
  }
}

export class MemoryStateStore implements StateStore {
  private state: PersistedState = emptyCopy();

  load(): PersistedState {
    return structuredClone(this.state);
  }

  save(s: PersistedState): void {
    this.state = structuredClone(s);
  }
}

export function appendHistory(h: HistoryEntry[], e: HistoryEntry[]): HistoryEntry[] {
  return [...h, ...e].slice(-MAX_HISTORY);
}
