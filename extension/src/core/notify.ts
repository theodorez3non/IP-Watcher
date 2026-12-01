import type { ProbeConfig } from './monitor';
import type { Change } from './types';

export interface NotifySettings {
  /** "Включить уведомления" for the main IP. */
  notifyMain: boolean;
  probes: ProbeConfig[];
}

/**
 * Keeps only the changes the user wants to be alerted about: the main IP follows `notifyMain`, a service
 * follows its own switch (on unless `notify` is explicitly false). Muted changes still show in the status
 * bar and the side panel, they just raise no modal, notification, sound or toast.
 */
export function notifiable(changes: Change[], s: NotifySettings): Change[] {
  return changes.filter((c) => {
    if (!c.probe) return s.notifyMain;
    return s.probes.find((p) => p.name === c.probe)?.notify !== false;
  });
}
