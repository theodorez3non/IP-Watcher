import * as vscode from 'vscode';
import { formatChange } from '../core/classify';
import type { Change, NodeNames } from '../core/types';

const ACCEPT = 'Принять новый IP';

export class Alerts {
  private modalOpen = false;

  /** `accept` receives the exact change the user saw, so an unseen newer address is never accepted. */
  constructor(private readonly accept: (change: Change) => void) {}

  get busy(): boolean {
    return this.modalOpen;
  }

  async show(change: Change, names: NodeNames): Promise<void> {
    const text = formatChange(change, names);
    if (change.severity === 'warning') {
      const pick = await vscode.window.showWarningMessage(text, ACCEPT);
      if (pick === ACCEPT) this.accept(change);
      return;
    }
    this.modalOpen = true;
    try {
      const pick = await vscode.window.showWarningMessage(
        'IP-Watcher: внешний IP изменился',
        { modal: true, detail: text },
        ACCEPT,
      );
      if (pick === ACCEPT) this.accept(change);
    } finally {
      this.modalOpen = false;
    }
  }
}
