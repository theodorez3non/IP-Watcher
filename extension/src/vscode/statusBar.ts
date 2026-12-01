import * as vscode from 'vscode';
import { statusView } from '../core/statusView';
import type { DisplayOptions } from '../core/statusView';
import type { NodeNames, PersistedState } from '../core/types';

export class StatusBar implements vscode.Disposable {
  private readonly item: vscode.StatusBarItem;

  constructor() {
    this.item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
    this.item.command = 'ipWatch.menu';
    this.item.show();
  }

  render(state: PersistedState, names: NodeNames, display: DisplayOptions): void {
    const v = statusView(state, names, display);
    this.item.text = v.text;
    this.item.tooltip = v.tooltip;
    this.item.backgroundColor =
      v.level === 'error' ? new vscode.ThemeColor('statusBarItem.errorBackground')
      : v.level === 'warning' ? new vscode.ThemeColor('statusBarItem.warningBackground')
      : undefined;
  }

  dispose(): void {
    this.item.dispose();
  }
}
