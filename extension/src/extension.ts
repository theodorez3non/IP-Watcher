import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import { AlertClaims } from './core/alertClaims';
import { formatChange } from './core/classify';
import {
  DEFAULT_INTERVAL_S, DEFAULT_IPV4_PROVIDERS, DEFAULT_IPV6_PROVIDERS, MAX_INTERVAL_S, MIN_INTERVAL_S,
} from './core/defaults';
import { nodeHttpGet } from './core/http';
import { LeaderGate, LeaderLock } from './core/leader';
import { Monitor } from './core/monitor';
import { notifiable } from './core/notify';
import { checkServiceNow } from './core/probes';
import { fingerprint } from './core/netFingerprint';
import { Scheduler } from './core/scheduler';
import { readServices, setExpectedIp, toDraft } from './core/settingsModel';
import { FileStateStore } from './core/store';
import { FocusBeacon, noWindowFocused } from './core/toast';
import type { Change } from './core/types';
import { Alerts } from './vscode/alerts';
import { SettingsPanel } from './vscode/settingsPanel';
import type { SeenMap } from './vscode/settingsPanel';
import { SidebarProvider } from './vscode/sidebar';
import { playAlert, showToast } from './vscode/sound';
import { StatusBar } from './vscode/statusBar';

const LOCK_STALE_MS = 15000;
const STATUS_REFRESH_MS = 2000;

export function activate(context: vscode.ExtensionContext): void {
  const dir = context.globalStorageUri.fsPath;
  const store = new FileStateStore(path.join(dir, 'state.json'));
  const lock = new LeaderLock(path.join(dir, 'leader.lock'), `${process.pid}-${Date.now()}`, Date.now, LOCK_STALE_MS);
  const gate = new LeaderGate(lock, Date.now);
  const claims = new AlertClaims(path.join(dir, 'alerted.json'));
  const focus = new FocusBeacon(path.join(dir, 'focus.json'), Date.now);

  const cfg = () => vscode.workspace.getConfiguration('ipWatch');
  const nonEmpty = (v: string[] | undefined, fallback: string[]) => (v && v.length > 0 ? v : fallback);
  const nodeNames = () => cfg().get<Record<string, string>>('nodeNames', {});

  const monitor = new Monitor({
    get: nodeHttpGet,
    store,
    now: Date.now,
    config: () => ({
      ipv4Providers: nonEmpty(cfg().get<string[]>('ipv4Providers'), DEFAULT_IPV4_PROVIDERS),
      ipv6Providers: nonEmpty(cfg().get<string[]>('ipv6Providers'), DEFAULT_IPV6_PROVIDERS),
      nodeNames: nodeNames(),
      probes: readServices(cfg().get<unknown>('services')),
    }),
  });

  const notifyCfg = () => ({
    notifyMain: cfg().get<boolean>('notifyMain', true),
    probes: readServices(cfg().get<unknown>('services')),
  });
  const display = () => ({
    location: cfg().get<boolean>('display.location', true),
    ipv4: cfg().get<boolean>('display.ipv4', true),
    ipv6: cfg().get<boolean>('display.ipv6', false),
  });
  const statusBar = new StatusBar();
  const sidebar = new SidebarProvider(() => ({ state: store.load(), names: nodeNames() }));
  const refresh = () => {
    try {
      statusBar.render(store.load(), nodeNames(), display());
    } catch {
      // state file briefly unreadable: keep the previous status text
    }
    sidebar.refresh();
    SettingsPanel.pushSeen();
  };

  // Accepting a service that has an expected IP means: the new address is the expected one from now on.
  const repin = async (changes: Change[]) => {
    let list = readServices(cfg().get<unknown>('services'));
    for (const c of changes) if (c.probe && c.to) list = setExpectedIp(list, c.probe, c.to.ip);
    await vscode.workspace.getConfiguration('ipWatch').update('services', list, vscode.ConfigurationTarget.Global);
    const names = changes.map((c) => `«${c.probe}» → ${c.to?.ip}`).join(', ');
    void vscode.window.showInformationMessage(`IP-Watcher: ожидаемый IP обновлён: ${names}`);
  };

  const alerts = new Alerts((change) => {
    void (async () => {
      if (monitor.isPinned(change)) await repin([change]);
      monitor.acceptChange(change);
      refresh();
    })();
  });

  // The window the user is looking at shows the alert; the shared claim file guarantees one alert per change.
  const showPendingAlerts = () => {
    if (!vscode.window.state.focused || alerts.busy) return;
    let fresh: Change[];
    try {
      fresh = claims.claim(notifiable(store.load().pending, notifyCfg())); // muted items stay red but raise no alert
    } catch {
      return;
    }
    if (fresh.length === 0) return;
    const names = nodeNames();
    void (async () => {
      for (const change of fresh) await alerts.show(change, names);
    })();
  };

  const scheduler = new Scheduler({
    intervalMs: () => {
      const s = cfg().get<number>('intervalSeconds', DEFAULT_INTERVAL_S);
      return Math.min(MAX_INTERVAL_S, Math.max(MIN_INTERVAL_S, s)) * 1000;
    },
    readFingerprint: () => fingerprint(os.networkInterfaces()),
    run: async (reason) => {
      const result = await monitor.check(reason);
      refresh();
      const loud = notifiable(result.newChanges, notifyCfg());
      if (cfg().get<boolean>('sound', true) && loud.some((c) => c.severity === 'critical')) playAlert();
      // nobody is looking at VS Code: the modal waits for the user, so also show a Windows notification now
      if (loud.length > 0 && !vscode.window.state.focused && noWindowFocused(focus.lastFocusedAt(), Date.now())) {
        const names = nodeNames();
        showToast('IP-Watcher: внешний IP изменился', loud.map((c) => formatChange(c, names)).join('\n'));
      }
      return result.recheckInMs;
    },
    now: Date.now,
    isLeader: () => gate.isLeader(),
  });

  const output = vscode.window.createOutputChannel('IP-Watcher');
  const showHistory = () => {
    const names = nodeNames();
    output.clear();
    const lines = store.load().history
      .slice()
      .reverse()
      .map((h) => `${new Date(h.at).toLocaleString('ru-RU')}  [${h.severity}]${h.accepted ? '' : ' (не принято)'}  ${formatChange(h, names)}`);
    output.appendLine(lines.length > 0 ? lines.join('\n') : 'Смен IP пока не было.');
    output.show();
  };
  const acceptAll = async () => {
    const pinned = store.load().pending.filter((c) => monitor.isPinned(c));
    if (pinned.length > 0) await repin(pinned);
    monitor.accept();
    refresh();
  };
  const checkNow = () => {
    if (gate.isLeader()) scheduler.trigger('manual');
    else void vscode.window.showInformationMessage('Проверку выполняет другое окно VS Code.');
  };
  const openNativeSettings = () => {
    void vscode.commands.executeCommand('workbench.action.openSettings', '@ext:local.ip-watch');
  };
  const seenMap = (): SeenMap => {
    try {
      return Object.fromEntries(Object.entries(store.load().probes).map(([name, e]) => [
        name, e.current ? { ip: e.current.ip, loc: [e.current.geo?.countryCode, e.current.geo?.city].filter(Boolean).join(' ') || null } : null,
      ]));
    } catch {
      return {};
    }
  };
  const openSettings = () => SettingsPanel.show({
    extensionUri: context.extensionUri,
    readDraft: () => toDraft({
      display: display(),
      services: readServices(cfg().get<unknown>('services')),
      intervalSeconds: cfg().get<number>('intervalSeconds', DEFAULT_INTERVAL_S),
      sound: cfg().get<boolean>('sound', true),
      nodeNames: nodeNames(),
      notifyMain: cfg().get<boolean>('notifyMain', true),
    }),
    save: async (v) => {
      const c = vscode.workspace.getConfiguration('ipWatch');
      const target = vscode.ConfigurationTarget.Global;
      await c.update('display.location', v.display.location, target);
      await c.update('display.ipv4', v.display.ipv4, target);
      await c.update('display.ipv6', v.display.ipv6, target);
      await c.update('services', v.services, target);
      await c.update('intervalSeconds', v.intervalSeconds, target);
      await c.update('sound', v.sound, target);
      await c.update('nodeNames', v.nodeNames, target);
      await c.update('notifyMain', v.notifyMain, target);
    },
    seen: seenMap,
    probeNow: (url) => checkServiceNow(url, nodeHttpGet),
    openNative: openNativeSettings,
  });
  const menu = async () => {
    const items = [
      { label: '$(check) Принять текущий IP', run: acceptAll },
      { label: '$(refresh) Проверить сейчас', run: checkNow },
      { label: '$(history) Показать историю', run: showHistory },
      { label: '$(gear) Настройки', run: openSettings },
    ];
    const pick = await vscode.window.showQuickPick(items, { placeHolder: 'IP-Watcher' });
    pick?.run();
  };

  const uiTimer = setInterval(() => {
    if (vscode.window.state.focused) focus.mark();
    refresh();
    showPendingAlerts();
  }, STATUS_REFRESH_MS);
  refresh();
  scheduler.start();

  context.subscriptions.push(
    statusBar,
    sidebar,
    vscode.window.registerFileDecorationProvider(sidebar),
    vscode.window.createTreeView('ipWatch.status', { treeDataProvider: sidebar }),
    output,
    vscode.window.onDidChangeWindowState((s) => {
      if (s.focused) focus.mark();
    }),
    vscode.workspace.onDidChangeConfiguration((ev) => {
      if (!ev.affectsConfiguration('ipWatch')) return;
      refresh();
      if (gate.isLeader()) scheduler.trigger('manual'); // new services or expectations are checked right away
    }),
    vscode.commands.registerCommand('ipWatch.accept', acceptAll),
    vscode.commands.registerCommand('ipWatch.checkNow', checkNow),
    vscode.commands.registerCommand('ipWatch.showHistory', showHistory),
    vscode.commands.registerCommand('ipWatch.openSettings', openSettings),
    vscode.commands.registerCommand('ipWatch.menu', menu),
    {
      dispose: () => {
        clearInterval(uiTimer);
        scheduler.stop();
        lock.release();
      },
    },
  );
}

export function deactivate(): void {}
