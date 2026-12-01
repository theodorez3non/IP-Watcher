import * as fs from 'fs';
import * as path from 'path';

const pkg = JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', 'package.json'), 'utf8'));
const src = fs.readFileSync(path.resolve(__dirname, '..', 'src', 'extension.ts'), 'utf8');

describe('settings button', () => {
  test('the command is declared with a gear icon', () => {
    const cmd = pkg.contributes.commands.find((c: { command: string }) => c.command === 'ipWatch.openSettings');
    expect(cmd).toMatchObject({ title: 'Настройки', category: 'IP-Watcher', icon: '$(gear)' });
  });

  test('the gear is in the sidebar toolbar, after the other buttons', () => {
    const toolbar: { command: string; when: string; group: string }[] = pkg.contributes.menus['view/title'];
    const gear = toolbar.find((m) => m.command === 'ipWatch.openSettings');
    expect(gear?.when).toBe('view == ipWatch.status');
    expect(gear?.group).toBe('navigation@4');
  });

  test('the command opens the settings filtered to this extension', () => {
    expect(src).toContain("registerCommand('ipWatch.openSettings'");
    expect(src).toContain("'workbench.action.openSettings', '@ext:local.ip-watch'");
  });

  test('the status bar menu offers settings too', () => {
    expect(src).toContain("label: '$(gear) Настройки'");
  });
});
