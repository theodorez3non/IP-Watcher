import { randomBytes } from 'crypto';
import * as vscode from 'vscode';
import { SERVICE_PRESETS, validateSettings } from '../core/settingsModel';
import type { CleanSettings, SettingsDraft } from '../core/settingsModel';
import { settingsHtml } from './settingsHtml';

export type SeenMap = Record<string, { ip: string; loc: string | null } | null>;

export interface SettingsPanelDeps {
  extensionUri: vscode.Uri;
  readDraft(): SettingsDraft;
  save(value: CleanSettings): Promise<void>;
  seen(): SeenMap;
  probeNow(url: string): Promise<{ ip: string; loc: string | null } | null>;
  openNative(): void;
}

/** One settings tab at a time; reopening reveals it. */
export class SettingsPanel {
  private static current: SettingsPanel | undefined;
  private lastSeenKey = '';

  static show(deps: SettingsPanelDeps): void {
    if (SettingsPanel.current) {
      SettingsPanel.current.panel.reveal();
      return;
    }
    SettingsPanel.current = new SettingsPanel(deps);
  }

  /** Keeps "what the service sees now" hints live while the tab is open. */
  static pushSeen(): void {
    SettingsPanel.current?.sendSeen();
  }

  private readonly panel: vscode.WebviewPanel;

  private constructor(private readonly deps: SettingsPanelDeps) {
    this.panel = vscode.window.createWebviewPanel('ipWatch.settings', 'IP-Watcher: настройки', vscode.ViewColumn.Active, {
      enableScripts: true,
      retainContextWhenHidden: true,
      localResourceRoots: [],
    });
    this.panel.iconPath = vscode.Uri.joinPath(deps.extensionUri, 'media', 'icon.png');
    this.panel.webview.html = settingsHtml(randomBytes(16).toString('base64'), this.panel.webview.cspSource);
    this.panel.webview.onDidReceiveMessage((msg) => void this.onMessage(msg));
    this.panel.onDidDispose(() => {
      SettingsPanel.current = undefined;
    });
  }

  private async onMessage(msg: { type?: string; draft?: SettingsDraft; index?: number; url?: string }): Promise<void> {
    switch (msg.type) {
      case 'ready':
      case 'reset':
        this.sendInit();
        return;
      case 'probeNow': {
        const result = await this.deps.probeNow(String(msg.url ?? '')).catch(() => null);
        void this.panel.webview.postMessage({ type: 'probeResult', index: msg.index, ok: result !== null, ...(result ?? {}) });
        return;
      }
      case 'openNative':
        this.deps.openNative();
        return;
      case 'save': {
        if (!msg.draft) return;
        const result = validateSettings(msg.draft);
        if (!result.value) {
          void this.panel.webview.postMessage({ type: 'errors', errors: result.errors });
          return;
        }
        try {
          await this.deps.save(result.value);
          void this.panel.webview.postMessage({ type: 'saved' });
        } catch (e) {
          void vscode.window.showErrorMessage(`IP-Watcher: не удалось сохранить настройки: ${String(e)}`);
        }
      }
    }
  }

  private sendInit(): void {
    const seen = this.deps.seen();
    this.lastSeenKey = JSON.stringify(seen);
    void this.panel.webview.postMessage({ type: 'init', draft: this.deps.readDraft(), seen, presets: SERVICE_PRESETS });
  }

  private sendSeen(): void {
    const seen = this.deps.seen();
    const key = JSON.stringify(seen);
    if (key === this.lastSeenKey) return;
    this.lastSeenKey = key;
    void this.panel.webview.postMessage({ type: 'seen', seen });
  }
}
