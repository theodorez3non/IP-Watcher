import { settingsHtml } from '../src/vscode/settingsHtml';

describe('settings page html', () => {
  const html = settingsHtml('NONCE123', 'vscode-resource:');

  test('has a strict CSP: no remote code, scripts only with the nonce', () => {
    expect(html).toContain("default-src 'none'");
    expect(html).toContain("script-src 'nonce-NONCE123'");
    expect(html).toContain('<script nonce="NONCE123">');
    expect(html).not.toMatch(/<script[^>]+src=/);
    expect(html).not.toMatch(/https?:\/\/(?!api\.|chatgpt\.)/); // no external resources (preset urls are data)
  });

  test('has the sections and the controls the user asked for', () => {
    for (const id of ['display', 'services', 'addService', 'presets', 'checking', 'nodeNames', 'addNode', 'save', 'reset', 'openNative']) {
      expect(html).toContain(`id="${id}"`);
    }
  });

  test('talks to the extension through postMessage', () => {
    expect(html).toContain('acquireVsCodeApi()');
    expect(html).toContain("type: 'ready'");
    expect(html).toContain("type: 'save'");
  });
});
