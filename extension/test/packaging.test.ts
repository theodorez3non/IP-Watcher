import * as fs from 'fs';
import * as path from 'path';

const root = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const exists = (rel: string) => fs.existsSync(path.join(root, rel));

describe('packaging', () => {
  test('the extension icon is a 128x128 PNG', () => {
    expect(pkg.icon).toBe('media/icon.png');
    const buf = fs.readFileSync(path.join(root, pkg.icon));
    expect(buf.subarray(1, 4).toString()).toBe('PNG');
    expect(buf.readUInt32BE(16)).toBe(128);
    expect(buf.readUInt32BE(20)).toBe(128);
  });

  test('the activity bar container uses an existing SVG icon', () => {
    const container = pkg.contributes.viewsContainers.activitybar[0];
    expect(container.id).toBe('ipWatch');
    expect(container.icon.endsWith('.svg')).toBe(true);
    expect(exists(container.icon)).toBe(true);
  });

  test('the status view lives in that container', () => {
    const views = pkg.contributes.views.ipWatch;
    expect(views.map((v: { id: string }) => v.id)).toContain('ipWatch.status');
  });

  test('every command in the view toolbar is declared and has an icon', () => {
    const declared = new Map<string, { icon?: string }>(
      pkg.contributes.commands.map((c: { command: string; icon?: string }) => [c.command, c]),
    );
    const toolbar = pkg.contributes.menus['view/title'];
    expect(toolbar.length).toBeGreaterThan(0);
    for (const item of toolbar) {
      expect(declared.has(item.command)).toBe(true);
      expect(declared.get(item.command)?.icon).toBeTruthy();
    }
  });

  test('the media folder is shipped in the .vsix', () => {
    const ignore = fs.readFileSync(path.join(root, '.vscodeignore'), 'utf8');
    expect(ignore).toContain('!media/**');
  });
});
