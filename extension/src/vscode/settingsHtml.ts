/**
 * The IP-Watcher settings page (a webview). No remote resources; all data arrives via postMessage and
 * is written into the DOM with textContent/value only, never as HTML.
 */
export function settingsHtml(nonce: string, cspSource: string): string {
  return `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>IP-Watcher: настройки</title>
<style>
  :root {
    --green: var(--vscode-charts-green, #3fb950);
    --red: var(--vscode-charts-red, #f85149);
    --yellow: var(--vscode-charts-yellow, #d29922);
    --blue: var(--vscode-charts-blue, #58a6ff);
    --purple: var(--vscode-charts-purple, #bc8cff);
    --border: var(--vscode-widget-border, var(--vscode-panel-border, rgba(128,128,128,.35)));
    --card: var(--vscode-editorWidget-background, rgba(128,128,128,.06));
    --muted: var(--vscode-descriptionForeground);
  }
  * { box-sizing: border-box; }
  body {
    margin: 0; padding: 24px 24px 96px;
    font-family: var(--vscode-font-family); font-size: var(--vscode-font-size);
    color: var(--vscode-foreground); background: var(--vscode-editor-background);
  }
  main { max-width: 860px; margin: 0 auto; }
  header { display: flex; align-items: center; gap: 12px; margin-bottom: 20px; }
  header .logo { width: 36px; height: 36px; border-radius: 9px; background: #0f172a; display: grid; place-items: center; }
  header h1 { font-size: 1.5em; margin: 0; font-weight: 600; }
  header p { margin: 2px 0 0; color: var(--muted); }
  section { background: var(--card); border: 1px solid var(--border); border-radius: 10px; padding: 16px 18px; margin-bottom: 16px; }
  section > h2 { display: flex; align-items: center; gap: 8px; font-size: 1.1em; margin: 0 0 4px; font-weight: 600; }
  section > h2 .dot { width: 10px; height: 10px; border-radius: 50%; }
  section > .sub { color: var(--muted); margin: 0 0 14px; }
  label.check { display: flex; align-items: center; gap: 8px; padding: 4px 0; cursor: pointer; }
  input[type=text], input[type=number] {
    width: 100%; padding: 6px 8px; border-radius: 4px;
    color: var(--vscode-input-foreground); background: var(--vscode-input-background);
    border: 1px solid var(--vscode-input-border, var(--border)); font: inherit;
  }
  input:focus { outline: 1px solid var(--vscode-focusBorder); outline-offset: -1px; }
  input.invalid { border-color: var(--vscode-inputValidation-errorBorder, var(--red)); }
  .field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
  .field > span.cap { font-size: .85em; color: var(--muted); }
  .err { color: var(--vscode-errorForeground, var(--red)); font-size: .85em; min-height: 0; }
  .err:empty { display: none; }
  .svc { border: 1px solid var(--border); border-left: 3px solid var(--purple); border-radius: 8px; padding: 12px; margin-bottom: 10px; background: var(--vscode-editor-background); }
  .svc .grid { display: grid; grid-template-columns: 1fr 2fr 1.2fr auto; gap: 10px; align-items: start; }
  .svc .hint { margin-top: 8px; font-size: .9em; color: var(--muted); display: flex; align-items: center; gap: 6px; }
  .svc .hint.ok::before { content: ''; width: 8px; height: 8px; border-radius: 50%; background: var(--green); }
  .svc .hint.bad::before { content: ''; width: 8px; height: 8px; border-radius: 50%; background: var(--red); }
  .svc .hint.none::before { content: ''; width: 8px; height: 8px; border-radius: 50%; background: var(--muted); opacity: .6; }
  .ipwrap { display: flex; gap: 6px; }
  .svc .foot { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: 8px; flex-wrap: wrap; }
  .svc .foot .hint { margin-top: 0; }
  button.toggle { background: transparent; color: var(--muted); border-color: var(--border); border-radius: 999px; padding: 3px 12px; font-size: .9em; }
  button.toggle:hover { background: var(--vscode-toolbar-hoverBackground); }
  button.toggle.on { color: var(--green); border-color: var(--green); background: color-mix(in srgb, var(--green) 14%, transparent); }
  .node { display: grid; grid-template-columns: 1fr 1fr auto; gap: 10px; align-items: start; margin-bottom: 8px; }
  button {
    font: inherit; cursor: pointer; border-radius: 4px; padding: 6px 12px; border: 1px solid transparent;
    color: var(--vscode-button-foreground); background: var(--vscode-button-background);
  }
  button:hover { background: var(--vscode-button-hoverBackground); }
  button.secondary { color: var(--vscode-button-secondaryForeground); background: var(--vscode-button-secondaryBackground); }
  button.secondary:hover { background: var(--vscode-button-secondaryHoverBackground); }
  button.ghost { background: transparent; color: var(--vscode-textLink-foreground); border-color: var(--border); }
  button.ghost:hover { background: var(--vscode-toolbar-hoverBackground); }
  button.icon { background: transparent; color: var(--muted); padding: 4px 8px; margin-top: 18px; }
  button.icon:hover { color: var(--red); background: var(--vscode-toolbar-hoverBackground); }
  button.small { padding: 3px 8px; font-size: .85em; white-space: nowrap; }
  .row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
  .chips { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; margin-top: 10px; }
  .chips > span { color: var(--muted); margin-right: 4px; }
  .chip { border-radius: 999px; padding: 3px 10px; background: transparent; color: var(--purple); border: 1px solid var(--purple); }
  .chip:hover { background: var(--vscode-toolbar-hoverBackground); }
  .interval { display: flex; align-items: center; gap: 8px; max-width: 220px; }
  .empty { color: var(--muted); font-style: italic; margin: 4px 0 10px; }
  footer {
    position: fixed; left: 0; right: 0; bottom: 0; padding: 12px 24px;
    background: var(--vscode-editor-background); border-top: 1px solid var(--border);
  }
  footer .inner { max-width: 860px; margin: 0 auto; display: flex; align-items: center; gap: 10px; }
  #status { margin-left: 8px; color: var(--muted); }
  #status.dirty { color: var(--yellow); }
  #status.saved { color: var(--green); }
  #status.error { color: var(--red); }
  #openNative { margin-left: auto; }
  @media (max-width: 640px) {
    .svc .grid, .node { grid-template-columns: 1fr; }
    button.icon { margin-top: 0; justify-self: end; }
  }
</style>
</head>
<body>
<main>
  <header>
    <div class="logo" aria-hidden="true">
      <svg width="26" height="26" viewBox="0 0 24 24"><path d="M1.5 12C4.5 6.8 8 4.5 12 4.5s7.5 2.3 10.5 7.5C19.5 17.2 16 19.5 12 19.5S4.5 17.2 1.5 12z" fill="#e2e8f0"/><circle cx="12" cy="12" r="4.6" fill="#22c55e"/><circle cx="12" cy="12" r="2.1" fill="#0f172a"/></svg>
    </div>
    <div><h1>IP-Watcher</h1><p>Настройки слежения за IP-адресом</p></div>
  </header>

  <section id="display">
    <h2><span class="dot" style="background: var(--blue)"></span>Отображение в статус-баре</h2>
    <p class="sub">Боковая панель всегда показывает всё.</p>
    <label class="check"><input type="checkbox" id="disp-location"> Текущая локация (страна и город или имя узла)</label>
    <label class="check"><input type="checkbox" id="disp-ipv4"> IPv4-адрес</label>
    <label class="check"><input type="checkbox" id="disp-ipv6"> IPv6-адрес</label>
  </section>

  <section id="mainIp">
    <h2><span class="dot" style="background: var(--blue)"></span>Основной IP</h2>
    <p class="sub">Внешний IPv4 и IPv6 этого компьютера. Если уведомления выключены, смена адреса видна в статус-баре и панели, но без окна, звука и системного уведомления.</p>
    <button id="notifyMain" class="toggle" type="button" aria-pressed="false"></button>
  </section>

  <section>
    <h2><span class="dot" style="background: var(--purple)"></span>Сервисы</h2>
    <p class="sub">Каждый сервис сам сообщает, какой IP он видит (страница …/cdn-cgi/trace). Если задан ожидаемый IP, любой другой адрес сразу вызывает тревогу.</p>
    <div id="services"></div>
    <div class="row"><button id="addService" class="ghost">+ Добавить сервис</button></div>
    <div id="presets" class="chips"></div>
  </section>

  <section id="checking">
    <h2><span class="dot" style="background: var(--green)"></span>Проверка</h2>
    <p class="sub">При запуске VS Code все локации проверяются сразу.</p>
    <div class="field">
      <span class="cap">Частота проверки</span>
      <div class="interval"><input type="number" id="interval" min="5" max="300" step="1"><span>сек</span></div>
      <span class="err" data-err="intervalSeconds"></span>
    </div>
    <label class="check" style="margin-top: 10px"><input type="checkbox" id="sound"> Звук при критичной тревоге</label>
  </section>

  <section>
    <h2><span class="dot" style="background: var(--yellow)"></span>Имена узлов</h2>
    <p class="sub">Вместо страны и города показывать имя вашего VPN-узла.</p>
    <div id="nodeNames"></div>
    <button id="addNode" class="ghost">+ Добавить узел</button>
  </section>
</main>

<footer>
  <div class="inner">
    <button id="save">Сохранить</button>
    <button id="reset" class="secondary">Отменить изменения</button>
    <span id="status"></span>
    <button id="openNative" class="ghost small">Все настройки VS Code</button>
  </div>
</footer>

<script nonce="${nonce}">
(function () {
  const vscode = acquireVsCodeApi();
  let draft = null;
  let seen = {};
  let presets = [];
  let errors = {};
  const probed = new WeakMap(); // service draft -> { ip, loc } from a "текущий" check
  const asked = new Map(); // request index -> service draft
  let nextAsk = 0;
  const $ = (id) => document.getElementById(id);

  function h(tag, props, children) {
    const el = document.createElement(tag);
    Object.assign(el, props || {});
    (children || []).forEach((c) => el.append(c));
    return el;
  }

  function setStatus(text, cls) {
    const s = $('status');
    s.textContent = text;
    s.className = cls || '';
  }

  function markDirty() { setStatus('Есть несохранённые изменения', 'dirty'); }

  function field(caption, value, errKey, placeholder, onInput) {
    const input = h('input', { type: 'text', value: value, placeholder: placeholder || '' });
    if (errors[errKey]) input.classList.add('invalid');
    input.addEventListener('input', () => { onInput(input.value); markDirty(); });
    const wrap = h('label', { className: 'field' }, [
      h('span', { className: 'cap', textContent: caption }),
      input,
      h('span', { className: 'err', textContent: errors[errKey] || '' }),
    ]);
    return { wrap, input };
  }

  /** A toggle button: "Включить уведомления", highlighted (and aria-pressed) while notifications are on. */
  function paintToggle(btn, on) {
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.classList.toggle('on', on);
    btn.textContent = (on ? '✓ ' : '') + 'Включить уведомления';
    btn.title = on ? 'Уведомления включены. Нажмите, чтобы выключить' : 'Уведомления выключены. Нажмите, чтобы включить';
  }

  function hintFor(s) {
    const v = probed.has(s) ? probed.get(s) : seen[s.name.trim()];
    if (v === undefined) return { text: 'ещё не проверялся', cls: 'none' };
    if (v === null) return { text: 'сервис не ответил', cls: 'bad' };
    const where = (v.loc ? v.loc + ' ' : '') + v.ip;
    const exp = s.expectedIp.trim();
    if (exp && exp !== v.ip) return { text: 'Сейчас видит: ' + where + ', ожидается ' + exp, cls: 'bad' };
    return { text: 'Сейчас видит: ' + where, cls: 'ok' };
  }

  function renderServices() {
    const list = $('services');
    list.replaceChildren();
    if (draft.services.length === 0) list.append(h('p', { className: 'empty', textContent: 'Сервисов нет. Добавьте свой или выберите шаблон ниже.' }));
    draft.services.forEach((s, i) => {
      const name = field('Название', s.name, 'services.' + i + '.name', 'Например, Claude', (v) => { s.name = v; refreshHint(i); });
      const url = field('Адрес страницы', s.url, 'services.' + i + '.url', 'домен, например chatgpt.com', (v) => { s.url = v; });
      const exp = field('Ожидаемый IP (необязательно)', s.expectedIp, 'services.' + i + '.expectedIp', 'любой', (v) => { s.expectedIp = v; refreshHint(i); });
      const useCurrent = h('button', { className: 'secondary small', textContent: 'текущий', title: 'Подставить IP, который сервис видит сейчас' });
      useCurrent.addEventListener('click', () => {
        const v = probed.get(s) || seen[s.name.trim()];
        if (v) { s.expectedIp = v.ip; exp.input.value = v.ip; refreshHint(draft.services.indexOf(s)); markDirty(); return; }
        // nothing known yet (new or unsaved service): ask the service right now
        const id = nextAsk++;
        asked.set(id, s);
        useCurrent.disabled = true;
        useCurrent.textContent = '…';
        setHint(draft.services.indexOf(s), 'Спрашиваю сервис…', 'none');
        vscode.postMessage({ type: 'probeNow', index: id, url: s.url });
      });
      const ipwrap = h('div', { className: 'ipwrap' });
      exp.input.replaceWith(ipwrap); // put the wrapper where the input was, then move the input into it
      ipwrap.append(exp.input, useCurrent);
      const remove = h('button', { className: 'icon', textContent: '✕', title: 'Удалить сервис' });
      remove.addEventListener('click', () => { draft.services.splice(i, 1); errors = {}; renderServices(); renderPresets(); markDirty(); });
      const hint = hintFor(s);
      const notify = h('button', { className: 'toggle notify', type: 'button' });
      paintToggle(notify, s.notify !== false);
      notify.addEventListener('click', () => { s.notify = !(s.notify !== false); paintToggle(notify, s.notify); markDirty(); });
      list.append(h('div', { className: 'svc' }, [
        h('div', { className: 'grid' }, [name.wrap, url.wrap, exp.wrap, remove]),
        h('div', { className: 'foot' }, [h('div', { className: 'hint ' + hint.cls, textContent: hint.text }), notify]),
      ]));
    });
  }

  function setHint(i, text, cls) {
    const card = $('services').children[i];
    const el = card && card.querySelector('.hint');
    if (!el) return;
    el.textContent = text;
    el.className = 'hint ' + cls;
  }

  function refreshHint(i) {
    const card = $('services').children[i];
    const el = card && card.querySelector('.hint');
    if (!el) return;
    const hint = hintFor(draft.services[i]);
    el.textContent = hint.text;
    el.className = 'hint ' + hint.cls;
  }

  function renderPresets() {
    const box = $('presets');
    box.replaceChildren();
    const used = new Set(draft.services.map((s) => s.url.trim()));
    const free = presets.filter((p) => !used.has(p.url));
    if (free.length === 0) return;
    box.append(h('span', { textContent: 'Шаблоны:' }));
    free.forEach((p) => {
      const chip = h('button', { className: 'chip', textContent: '+ ' + p.name, title: p.url });
      chip.addEventListener('click', () => { draft.services.push({ name: p.name, url: p.url, expectedIp: '', notify: true }); renderServices(); renderPresets(); markDirty(); });
      box.append(chip);
    });
  }

  function renderNodes() {
    const list = $('nodeNames');
    list.replaceChildren();
    if (draft.nodeNames.length === 0) list.append(h('p', { className: 'empty', textContent: 'Имён нет.' }));
    draft.nodeNames.forEach((n, i) => {
      const ip = field('IP-адрес узла', n.ip, 'nodeNames.' + i + '.ip', '192.0.2.156', (v) => { n.ip = v; });
      const name = field('Имя', n.name, 'nodeNames.' + i + '.name', 'Germany-1', (v) => { n.name = v; });
      const remove = h('button', { className: 'icon', textContent: '✕', title: 'Удалить' });
      remove.addEventListener('click', () => { draft.nodeNames.splice(i, 1); errors = {}; renderNodes(); markDirty(); });
      list.append(h('div', { className: 'node' }, [ip.wrap, name.wrap, remove]));
    });
  }

  function render() {
    $('disp-location').checked = draft.display.location;
    $('disp-ipv4').checked = draft.display.ipv4;
    $('disp-ipv6').checked = draft.display.ipv6;
    $('interval').value = String(draft.intervalSeconds);
    $('interval').classList.toggle('invalid', !!errors.intervalSeconds);
    document.querySelector('[data-err="intervalSeconds"]').textContent = errors.intervalSeconds || '';
    $('sound').checked = draft.sound;
    paintToggle($('notifyMain'), draft.notifyMain !== false);
    renderServices();
    renderPresets();
    renderNodes();
  }

  [['disp-location', 'location'], ['disp-ipv4', 'ipv4'], ['disp-ipv6', 'ipv6']].forEach(([id, key]) => {
    $(id).addEventListener('change', (e) => { draft.display[key] = e.target.checked; markDirty(); });
  });
  $('interval').addEventListener('input', (e) => { draft.intervalSeconds = Number(e.target.value); markDirty(); });
  $('sound').addEventListener('change', (e) => { draft.sound = e.target.checked; markDirty(); });
  $('notifyMain').addEventListener('click', () => { draft.notifyMain = !(draft.notifyMain !== false); paintToggle($('notifyMain'), draft.notifyMain); markDirty(); });
  $('addService').addEventListener('click', () => {
    draft.services.push({ name: '', url: '', expectedIp: '', notify: true });
    renderServices();
    const inputs = $('services').querySelectorAll('.svc:last-child input');
    if (inputs[0]) inputs[0].focus();
    markDirty();
  });
  $('addNode').addEventListener('click', () => { draft.nodeNames.push({ ip: '', name: '' }); renderNodes(); markDirty(); });
  $('save').addEventListener('click', () => { vscode.postMessage({ type: 'save', draft: draft }); setStatus('Сохраняю…'); });
  $('reset').addEventListener('click', () => vscode.postMessage({ type: 'reset' }));
  $('openNative').addEventListener('click', () => vscode.postMessage({ type: 'openNative' }));

  window.addEventListener('message', (event) => {
    const msg = event.data;
    if (msg.type === 'init') {
      draft = msg.draft; seen = msg.seen || {}; presets = msg.presets || []; errors = {};
      render(); setStatus('');
    } else if (msg.type === 'seen') {
      seen = msg.seen || {};
      if (draft) draft.services.forEach((_, i) => refreshHint(i));
    } else if (msg.type === 'probeResult') {
      const s = asked.get(msg.index);
      asked.delete(msg.index);
      const i = s ? draft.services.indexOf(s) : -1;
      if (i < 0) return; // the card was removed meanwhile
      const card = $('services').children[i];
      const btn = card.querySelector('.ipwrap button');
      btn.disabled = false;
      btn.textContent = 'текущий';
      if (!msg.ok) {
        setHint(i, 'Не удалось узнать IP: сервис не ответил или по адресу нет страницы …/cdn-cgi/trace', 'bad');
        return;
      }
      probed.set(s, { ip: msg.ip, loc: msg.loc });
      s.expectedIp = msg.ip;
      card.querySelector('.ipwrap input').value = msg.ip;
      refreshHint(i);
      markDirty();
    } else if (msg.type === 'errors') {
      errors = msg.errors || {};
      render();
      setStatus('Исправьте ошибки: ' + Object.keys(errors).length, 'error');
    } else if (msg.type === 'saved') {
      errors = {};
      render();
      setStatus('Сохранено ✓', 'saved');
    }
  });

  vscode.postMessage({ type: 'ready' });
})();
</script>
</body>
</html>`;
}
