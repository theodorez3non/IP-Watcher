import { changeTitle, formatChangeBody, labelOf } from './classify';
import type { Change, NodeNames, PersistedState, Status } from './types';

export interface SidebarNode {
  /** Stable and unique: VS Code keeps expand state and decorations by it. */
  id: string;
  label: string;
  description?: string;
  tooltip?: string;
  /** Codicon name. */
  icon: string;
  /** Theme color ids (e.g. `charts.green`). */
  iconColor?: string;
  labelColor?: string;
  badge?: string;
  command?: string;
  children?: SidebarNode[];
}

const GREEN = 'charts.green';
const YELLOW = 'charts.yellow';
const RED = 'charts.red';
const BLUE = 'charts.blue';
const PURPLE = 'charts.purple';
const GREY = 'disabledForeground';
const MUTED = 'descriptionForeground';

const STATUS: Record<Status, { label: string; icon: string; color: string }> = {
  ok: { label: 'Всё в порядке', icon: 'pass', color: GREEN },
  warning: { label: 'Внимание: IP изменился', icon: 'warning', color: YELLOW },
  critical: { label: 'IP изменился!', icon: 'error', color: RED },
  offline: { label: 'Нет связи', icon: 'debug-disconnect', color: GREY },
  checking: { label: 'Проверка…', icon: 'sync', color: GREY },
};

const severityColor = (c: Change) => (c.severity === 'critical' ? RED : YELLOW);
const severityIcon = (c: Change) => (c.severity === 'critical' ? 'error' : 'warning');

/** Marks a row as having a pending change: red/yellow icon and label, "!" badge. */
function flagged(node: SidebarNode, change: Change | undefined): SidebarNode {
  if (!change) return node;
  const color = severityColor(change);
  return { ...node, icon: severityIcon(change), iconColor: color, labelColor: color, badge: '!' };
}

export function sidebarTree(state: PersistedState, names: NodeNames): SidebarNode[] {
  const s = STATUS[state.status];
  const nodes: SidebarNode[] = [{
    id: 'status', label: s.label, icon: s.icon, iconColor: s.color, labelColor: s.color,
    tooltip: 'Нажмите, чтобы проверить сейчас', command: 'ipWatch.checkNow',
  }];

  const known = state.current !== null;
  const mainChange = (family: 'v4' | 'v6') => state.pending.find((c) => !c.probe && c.family === family);
  const main: SidebarNode[] = [
    flagged({ id: 'main.v4', label: 'IPv4', description: known ? labelOf(state.current?.v4 ?? null, names) : '…', icon: 'circle-filled', iconColor: BLUE }, mainChange('v4')),
    flagged({ id: 'main.v6', label: 'IPv6', description: known ? labelOf(state.current?.v6 ?? null, names) : '…', icon: 'circle-filled', iconColor: BLUE }, mainChange('v6')),
  ];
  nodes.push({ id: 'main', label: 'Основной IP', icon: 'globe', iconColor: BLUE, children: main });

  const services: SidebarNode[] = Object.entries(state.probes).map(([name, entry]) => {
    const seen = entry.current ? labelOf(entry.current, names) : 'нет ответа';
    const tooltip = [name, `Видит: ${seen}`, ...(entry.expected ? [`Ожидается: ${entry.expected}`] : [])].join('\n');
    return flagged({
      id: `service:${name}`, label: name, description: seen, tooltip, command: 'ipWatch.openSettings',
      icon: 'hubot', iconColor: entry.current ? PURPLE : GREY,
    }, state.pending.find((c) => c.probe === name));
  });
  if (services.length === 0) {
    services.push({ id: 'services.add', label: 'Добавить сервис…', icon: 'add', iconColor: MUTED, command: 'ipWatch.openSettings' });
  }
  nodes.push({ id: 'services', label: 'Сервисы', icon: 'hubot', iconColor: PURPLE, children: services });

  if (state.pending.length > 0) {
    const worst = state.pending.some((c) => c.severity === 'critical') ? RED : YELLOW;
    nodes.push({
      id: 'changes', label: 'Изменения', icon: 'bell-dot', iconColor: worst, labelColor: worst,
      children: state.pending.map((c) => ({
        id: `change:${changeTitle(c)}`, label: changeTitle(c), description: formatChangeBody(c, names),
        icon: severityIcon(c), iconColor: severityColor(c), labelColor: severityColor(c),
      })),
    });
  }

  if (state.current) {
    nodes.push({
      id: 'checked', label: 'Проверено', icon: 'clock', iconColor: MUTED,
      description: new Date(state.current.at).toLocaleTimeString('ru-RU'),
    });
  }
  return nodes;
}
