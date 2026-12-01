import * as fs from 'fs';
import * as path from 'path';
import { spawnSync } from 'child_process';

const root = path.resolve(__dirname, '..');
const repo = path.resolve(root, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

describe('product name IP-Watcher', () => {
  test('the extension is shown as IP-Watcher', () => {
    expect(pkg.displayName).toBe('IP-Watcher');
    expect(pkg.contributes.viewsContainers.activitybar[0].title).toBe('IP-Watcher');
    for (const c of pkg.contributes.commands) expect(c.category).toBe('IP-Watcher');
  });

  test('the id and the settings keys stay, so the new version installs over the old one and keeps the settings', () => {
    expect(`${pkg.publisher}.${pkg.name}`).toBe('local.ip-watch');
    const keys = pkg.contributes.configuration.flatMap((g: { properties: object }) => Object.keys(g.properties));
    expect(keys.every((k: string) => k.startsWith('ipWatch.'))).toBe(true);
  });

  test('the old name is gone from every tracked file', () => {
    // git grep exits with 1 when nothing matches, which is the expected outcome here
    const r = spawnSync('git', ['grep', '-l', 'IP' + ' Watch'], { cwd: repo, encoding: 'utf8' });
    expect(r.status).toBe(1);
    expect(r.stdout.trim()).toBe('');
  });

  test('the release publishes ip-watcher-<version>.vsix', () => {
    const wf = fs.readFileSync(path.join(repo, '.github', 'workflows', 'release.yml'), 'utf8');
    expect(wf).toContain('file="ip-watcher-$VERSION.vsix"');
    expect(wf).toContain('npm run package -- --out "$file"');
  });
});
