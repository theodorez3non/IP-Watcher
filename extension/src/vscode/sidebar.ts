import * as vscode from 'vscode';
import { sidebarTree } from '../core/sidebarTree';
import type { SidebarNode } from '../core/sidebarTree';
import type { NodeNames, PersistedState } from '../core/types';

const SCHEME = 'ipwatch-row';

/**
 * Native tree in the IP-Watcher activity-bar view. Icons are colored with ThemeIcon colors; labels are
 * colored (and get a "!" badge) through a file decoration on a per-row pseudo URI.
 */
export class SidebarProvider implements vscode.TreeDataProvider<SidebarNode>, vscode.FileDecorationProvider {
  private readonly treeEmitter = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this.treeEmitter.event;
  private readonly decoEmitter = new vscode.EventEmitter<vscode.Uri[] | undefined>();
  readonly onDidChangeFileDecorations = this.decoEmitter.event;

  private nodes: SidebarNode[] = [];
  private key = '';
  private decorations = new Map<string, { color?: string; badge?: string }>();

  constructor(private readonly load: () => { state: PersistedState; names: NodeNames }) {}

  refresh(): void {
    if (!this.compute()) return;
    this.treeEmitter.fire();
    this.decoEmitter.fire(undefined);
  }

  getChildren(node?: SidebarNode): SidebarNode[] {
    if (node) return node.children ?? [];
    if (this.nodes.length === 0) this.compute();
    return this.nodes;
  }

  getTreeItem(n: SidebarNode): vscode.TreeItem {
    const item = new vscode.TreeItem(
      n.label,
      n.children ? vscode.TreeItemCollapsibleState.Expanded : vscode.TreeItemCollapsibleState.None,
    );
    item.id = n.id;
    item.description = n.description;
    item.tooltip = n.tooltip ?? (n.description ? `${n.label}: ${n.description}` : n.label);
    item.iconPath = new vscode.ThemeIcon(n.icon, n.iconColor ? new vscode.ThemeColor(n.iconColor) : undefined);
    if (n.labelColor || n.badge) item.resourceUri = vscode.Uri.from({ scheme: SCHEME, path: `/${encodeURIComponent(n.id)}` });
    if (n.command) item.command = { command: n.command, title: n.label };
    return item;
  }

  provideFileDecoration(uri: vscode.Uri): vscode.FileDecoration | undefined {
    if (uri.scheme !== SCHEME) return undefined;
    const d = this.decorations.get(decodeURIComponent(uri.path.slice(1)));
    if (!d) return undefined;
    return new vscode.FileDecoration(d.badge, undefined, d.color ? new vscode.ThemeColor(d.color) : undefined);
  }

  dispose(): void {
    this.treeEmitter.dispose();
    this.decoEmitter.dispose();
  }

  /** Returns true when the tree changed. */
  private compute(): boolean {
    let nodes: SidebarNode[];
    try {
      const { state, names } = this.load();
      nodes = sidebarTree(state, names);
    } catch {
      return false; // state file briefly unreadable: keep what is shown
    }
    const key = JSON.stringify(nodes);
    if (key === this.key) return false;
    this.key = key;
    this.nodes = nodes;
    this.decorations = new Map();
    const walk = (list: SidebarNode[]) => {
      for (const n of list) {
        if (n.labelColor || n.badge) this.decorations.set(n.id, { color: n.labelColor, badge: n.badge });
        if (n.children) walk(n.children);
      }
    };
    walk(nodes);
    return true;
  }
}
