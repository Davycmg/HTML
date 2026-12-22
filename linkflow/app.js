/* 連結流程：主畫面 */
(() => {
  'use strict';
  const page = document.getElementById('seed') ? document.documentElement.outerHTML : ''; // 單檔版另存用，要在畫面產生前取得
  const $ = id => document.getElementById(id);
  const dlg = $('dlg');
  const ALL = '*all', FLOWS = '*flows', NONE = '*none';
  let view = ALL, q = '';
  const canTabs = !!(window.chrome && chrome.tabs && chrome.tabs.create);

  // ---------- 執行進度（只存在這台裝置） ----------
  const RUN = 'linkflow-run';
  const runs = () => { try { return JSON.parse(localStorage.getItem(RUN)) || {}; } catch (e) { return {}; } };
  function setRun(id, n) { const r = runs(); if (n) r[id] = n; else delete r[id]; localStorage.setItem(RUN, JSON.stringify(r)); render(); }

  // ---------- 畫面 ----------
  function match(l) {
    if (!q) return true;
    const s = [l.t, l.url, l.n, l.name, l.tag, (l.tags || []).join(' ')].join(' ').toLowerCase();
    return q.toLowerCase().split(/\s+/).every(w => s.includes(w));
  }
  function go(v) { view = v; q = $('q').value = ''; render(); scrollTo(0, 0); }

  function render() {
    const db = LF.load(), links = LF.links(db), flows = LF.flows(db), tags = LF.tagCounts(db);
    if (!view.startsWith('*') && !tags.some(t => t[0] === view)) view = ALL;
    const item = (v, name, n) => h('button', { 'aria-current': v === view ? 'page' : null, onclick: () => go(v) }, h('span', {}, name), h('span', {}, String(n)));
    const side = $('side'), pos = [side.scrollLeft, side.scrollTop];
    side.replaceChildren(
      item(ALL, '全部連結', links.length), item(FLOWS, '所有流程', flows.length), h('hr'),
      ...tags.map(([t, n]) => item(t, t, n)),
      item(NONE, '沒有 tag', links.filter(l => !l.tags.length).length));
    [side.scrollLeft, side.scrollTop] = pos;

    const main = $('main'), isTag = !view.startsWith('*');
    const title = isTag ? view : { [ALL]: '全部連結', [FLOWS]: '所有流程', [NONE]: '沒有 tag' }[view];
    const shownLinks = view === FLOWS ? [] : links.filter(l => (isTag ? l.tags.includes(view) : view === NONE ? !l.tags.length : true) && match(l));
    const flowHit = f => match(f) || f.steps.some(s => db.items[s.l] && match(db.items[s.l]));
    const shownFlows = flows.filter(f => (isTag ? f.tag === view : view === FLOWS || (view === ALL && q)) && flowHit(f));
    const out = [h('div', { class: 'head' }, h('h2', {}, title),
      isTag && h('button', { class: 'plain', onclick: () => tagDialog(view) }, '改 tag 名稱'),
      isTag && h('button', { onclick: () => flowDialog({ tag: view, name: '', steps: [] }) }, '新增流程'))];
    if (isTag || view === FLOWS || shownFlows.length) {
      if (view !== FLOWS) out.push(h('h3', {}, '流程'));
      else out.push(h('h3', {}, ''));
      if (shownFlows.length) out.push(...shownFlows.map(f => flowCard(db, f)));
      else out.push(h('p', { class: 'empty' }, q ? '沒有符合的流程。' : isTag ? '這個 tag 還沒有流程。按「新增流程」，把連結排成固定順序。' : '還沒有流程。先選一個 tag，再按「新增流程」。'));
    }
    if (view !== FLOWS) {
      out.push(h('h3', {}, q ? `連結（符合 ${shownLinks.length} 個）` : '連結'));
      if (shownLinks.length) out.push(...shownLinks.map(linkCard));
      else out.push(h('p', { class: 'empty' }, q ? '沒有符合的連結。' : '還沒有連結。按「新增連結」，或從「選單」匯入書籤檔。'));
    }
    main.replaceChildren(...out);
    syncLabel(db);
  }

  function linkCard(l) {
    return h('article', { class: 'link' }, h('div', { class: 'body' },
      h('a', { class: 't', href: l.url, target: '_blank', rel: 'noopener noreferrer' }, l.t || l.url),
      h('div', { class: 'meta' }, LF.host(l.url) + '，' + new Date(l.a).toLocaleDateString('zh-TW')),
      l.n && h('div', { class: 'note' }, l.n),
      l.tags.length > 0 && h('div', { class: 'tags' }, l.tags.map(t => h('button', { class: 'tag', onclick: () => go(t) }, t)))),
      h('button', { class: 'plain', onclick: () => linkDialog(l) }, '編輯'));
  }

  function flowCard(db, f) {
    const steps = f.steps.map(s => ({ s, l: db.items[s.l] })).filter(x => x.l && !x.l.x);
    const at = Math.min(runs()[f.id] || 0, steps.length);
    const open = i => { if (LF.native) LF.native.openUrl(steps[i].l.url); else window.open(steps[i].l.url, '_blank', 'noopener'); setRun(f.id, i + 1); };
    return h('section', { class: 'flow' }, h('div', { class: 'bar' },
      h('strong', {}, f.name),
      view !== f.tag && h('button', { class: 'tag', onclick: () => go(f.tag) }, f.tag),
      at > 0 && h('button', { class: 'plain', onclick: () => setRun(f.id, 0) }, '重來'),
      h('button', { class: 'plain', onclick: () => flowDialog(f) }, '編排'),
      canTabs && steps.length > 1 && h('button', { onclick: async () => { for (const x of steps) await chrome.tabs.create({ url: x.l.url, active: false }); toast(`已依序開啟 ${steps.length} 個分頁`); } }, '全部開啟'),
      steps.length > 0 && at < steps.length && h('button', { class: 'go', onclick: () => open(at) }, at ? `開啟第 ${at + 1} 步` : '開始'),
      steps.length > 0 && at >= steps.length && h('span', { class: 'meta' }, '已完成')),
      steps.length ? h('ol', { class: 'rail' }, steps.map(({ s, l }, i) => h('li', { class: i < at ? 'done' : i === at ? 'next' : '' },
        h('span', { class: 'no' }, String(i + 1)),
        h('div', { class: 's' }, h('a', { href: l.url, target: '_blank', rel: 'noopener noreferrer', onclick: () => setTimeout(() => setRun(f.id, i + 1)) }, l.t || l.url),
          s.m && h('div', { class: 'meta' }, s.m)))))
        : h('p', { class: 'meta' }, '還沒有步驟。按「編排」加入連結。'));
  }

  // ---------- 對話框 ----------
  function show(...kids) { dlg.replaceChildren(...kids.flat().filter(Boolean)); if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; }
  const close = () => dlg.close();
  const cancel = () => h('button', { type: 'button', onclick: close }, '取消');
  window.LFback = () => (dlg.open ? (close(), true) : view !== ALL ? (go(ALL), true) : false); // Android 返回鍵

  function linkDialog(l) {
    const isNew = !l;
    l = l || { url: '', t: '', n: '', tags: view.startsWith('*') ? [] : [view] };
    const url = h('input', { value: l.url, inputmode: 'url', placeholder: 'https://' }), t = h('input', { value: l.t });
    const tags = h('input', { value: l.tags.join(', ') }), n = h('textarea', { value: l.n || '' }), err = h('p', { class: 'err', role: 'alert' });
    const chips = h('div', { class: 'tags' });
    const draw = () => {
      const cur = LF.parseTags(tags.value);
      chips.replaceChildren(...LF.suggestTags(LF.load(), url.value).slice(0, 14).map(x => h('button', {
        type: 'button', class: 'tag', 'aria-pressed': String(cur.includes(x)),
        onclick: () => { tags.value = (cur.includes(x) ? cur.filter(y => y !== x) : cur.concat(x)).join(', '); draw(); },
      }, x)));
    };
    tags.addEventListener('input', draw); url.addEventListener('change', draw); draw();
    show(h('form', { onsubmit: e => {
      e.preventDefault();
      const u = url.value.trim();
      if (!LF.isWeb(u)) { err.textContent = '網址要以 http:// 或 https:// 開頭'; return; }
      const dup = LF.byUrl(LF.load(), u);
      if (dup && dup.id !== l.id) { err.textContent = `這個網址已經存過了：「${dup.t}」`; return; }
      LF.saveLink({ id: l.id, url: u, t: t.value.trim() || LF.host(u), tags: LF.parseTags(tags.value), n: n.value.trim() });
      close(); toast('已儲存');
    } }, h('h2', {}, isNew ? '新增連結' : '編輯連結'),
      h('label', {}, '網址', url), h('label', {}, '標題', t), h('label', {}, 'Tag（用逗號分開）', tags, chips), h('label', {}, '備註', n), err,
      h('div', { class: 'acts' }, !isNew && h('button', { type: 'button', class: 'plain warn left', onclick: () => { LF.remove(l.id); close(); toast('已刪除連結', () => LF.restore(l.id)); } }, '刪除'),
        cancel(), h('button', { class: 'go' }, '儲存'))));
    if (isNew) url.focus();
  }

  function tagDialog(tag) {
    const name = h('input', { value: tag });
    show(h('form', { onsubmit: e => {
      e.preventDefault();
      const v = name.value.replace(/[,，]/g, ' ').trim();
      if (v && v !== tag) { view = v; LF.renameTag(tag, v); }
      close();
    } }, h('h2', {}, '改 tag 名稱'), h('p', { class: 'hint' }, '改成已有的 tag 名稱，兩個 tag 會合併。'), h('label', {}, '名稱', name),
      h('div', { class: 'acts' }, cancel(), h('button', { class: 'go' }, '儲存'))));
  }

  function flowDialog(f) {
    const db = LF.load();
    let steps = f.steps.filter(s => db.items[s.l] && !db.items[s.l].x).map(s => ({ ...s }));
    const pool = LF.links(db).filter(l => l.tags.includes(f.tag));
    const name = h('input', { value: f.name, placeholder: '例如：主日投影片流程' });
    const list = h('ol', { class: 'steps' }), pick = h('div', { class: 'pick' }), find = h('input', { type: 'search', placeholder: '找這個 tag 的連結', 'aria-label': '找連結' });
    const err = h('p', { class: 'err', role: 'alert' });
    const move = (i, j) => { if (j < 0 || j >= steps.length) return; steps.splice(j, 0, steps.splice(i, 1)[0]); draw(); };

    function draw() {
      list.replaceChildren(...steps.map((s, i) => {
        const t = db.items[s.l].t || db.items[s.l].url;
        const li = h('li', {}, h('span', { class: 'grip', title: '拖曳排序' }, '⠿ ' + (i + 1)), h('div', { class: 's' }, t),
          h('div', {}, h('button', { type: 'button', class: 'plain', 'aria-label': '上移', disabled: !i, onclick: () => move(i, i - 1) }, '↑'),
            h('button', { type: 'button', class: 'plain', 'aria-label': '下移', disabled: i === steps.length - 1, onclick: () => move(i, i + 1) }, '↓'),
            h('button', { type: 'button', class: 'plain warn', 'aria-label': '移除', onclick: () => { steps.splice(i, 1); draw(); } }, '✕')),
          h('input', { value: s.m || '', placeholder: '這一步要做什麼（可不填）', 'aria-label': '步驟說明', maxlength: 100, oninput: e => { s.m = e.target.value; } }));
        li.step = s;
        li.querySelector('.grip').addEventListener('pointerdown', e => drag(e, li));
        return li;
      }));
      if (!steps.length) list.append(h('p', { class: 'empty' }, '從下面點連結，依序加入步驟。'));
    }
    function drag(e, li) {
      e.preventDefault();
      li.classList.add('drag');
      const mv = ev => {
        const box = dlg.getBoundingClientRect();
        if (ev.clientY > box.bottom - 50) dlg.scrollTop += 12; else if (ev.clientY < box.top + 50) dlg.scrollTop -= 12;
        for (const o of list.children) {
          if (o === li) continue;
          const r = o.getBoundingClientRect(), mid = r.top + r.height / 2;
          const before = !!(li.compareDocumentPosition(o) & Node.DOCUMENT_POSITION_PRECEDING);
          if (before && ev.clientY < mid) { o.before(li); break; }
          if (!before && ev.clientY > mid) o.after(li);
        }
      };
      const up = () => {
        removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
        steps = [...list.children].map(x => x.step); draw();
      };
      addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    }
    function drawPick() {
      const w = find.value.trim().toLowerCase();
      const hit = pool.filter(l => (l.t + ' ' + l.url).toLowerCase().includes(w));
      pick.replaceChildren(...hit.map(l => h('button', { type: 'button', onclick: () => { steps.push({ l: l.id }); draw(); } }, '＋ ' + (l.t || l.url))));
      if (!hit.length) pick.append(h('p', { class: 'hint', style: 'margin:12px' }, '沒有連結'));
    }
    find.addEventListener('input', drawPick);
    find.addEventListener('keydown', e => { if (e.key === 'Enter') e.preventDefault(); });
    draw(); drawPick();
    show(h('form', { onsubmit: e => {
      e.preventDefault();
      if (!name.value.trim()) { err.textContent = '請幫流程取個名稱'; name.focus(); return; }
      LF.saveFlow({ id: f.id, tag: f.tag, name: name.value.trim(), steps: steps.map(s => (s.m && s.m.trim() ? { l: s.l, m: s.m.trim() } : { l: s.l })) });
      close(); toast('已儲存流程');
    } }, h('h2', {}, `${f.id ? '編排流程' : '新增流程'}（${f.tag}）`), h('label', {}, '流程名稱', name),
      h('h3', {}, '步驟'), list, h('h3', {}, '加入連結'), find, pick, err,
      h('div', { class: 'acts' }, f.id && h('button', { type: 'button', class: 'plain warn left', onclick: () => { LF.remove(f.id); close(); toast('已刪除流程', () => LF.restore(f.id)); } }, '刪除流程'),
        cancel(), h('button', { class: 'go' }, '儲存'))));
  }

  // ---------- 選單、匯入、匯出 ----------
  function download(name, type, text) {
    if (LF.native) { LF.native.exportFile(name, type, text); return; }
    const a = h('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
  const day = () => new Date().toLocaleDateString('sv').replace(/-/g, '');
  function menu() {
    const b = (t, f) => h('button', { onclick: () => { close(); f(); } }, t);
    show(h('h2', {}, '選單'), h('div', { class: 'menu' },
      b('同步設定', syncDialog),
      b('匯入檔案（Raindrop／Chrome 書籤 HTML、備份檔）', () => $('file').click()),
      page && b('另存 HTML（含目前所有連結與流程）', () => download(`連結流程_${day()}.html`, 'text/html',
        '<!DOCTYPE html>\n' + page.replace(/(<script[^>]*id="seed"[^>]*>)[\s\S]*?(<\/script>)/, (m, a, z) => a + LF.exportJson().replace(/</g, '\\u003c') + z))),
      b('匯出備份檔（含流程）', () => download(`連結流程備份_${day()}.json`, 'application/json', LF.exportJson())),
      b('匯出書籤 HTML（可匯入 Raindrop，不含流程）', () => download(`bookmarks_${day()}.html`, 'text/html', LF.exportBookmarks()))),
      h('div', { class: 'acts' }, h('button', { onclick: close }, '關閉')));
  }
  $('file').addEventListener('change', async e => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    try { const r = LF.importText(await f.text()); toast(`檔案有 ${r.total} 個連結，更新了 ${r.changed} 筆資料`); } catch (x) { toast('匯入失敗：' + x.message); }
  });

  // ---------- 同步 ----------
  let state = '', timer;
  function syncLabel(db) {
    const n = Object.keys(db.dirty).length;
    $('syncBtn').textContent = !db.sync ? '未設定同步' : state || (n ? `${n} 筆待同步` : '已同步');
  }
  async function doSync(loud) {
    if (!LF.load().sync) return;
    state = '同步中…'; syncLabel(LF.load());
    try { await LF.sync(); state = ''; if (loud) toast('同步完成'); } catch (e) { state = '同步失敗'; if (loud) toast(e instanceof TypeError ? '同步失敗：連不上同步網址，請檢查網路與網址' : '同步失敗：' + e.message); }
    render();
  }
  function syncDialog() {
    const cur = LF.load().sync || { url: '', key: '' }, err = h('p', { class: 'err', role: 'alert' });
    const url = h('input', { value: cur.url, placeholder: 'https://script.google.com/macros/s/…/exec' }), key = h('input', { value: cur.key, autocomplete: 'off' });
    show(h('form', { onsubmit: e => {
      e.preventDefault();
      try { LF.setSync(url.value.trim(), key.value); } catch (x) { err.textContent = x.message; return; }
      close(); doSync(true);
    } }, h('h2', {}, '同步設定'),
      h('p', { class: 'hint' }, '網頁、手機 App、Chrome 擴充功能填入同一組設定，就會共用同一份連結與流程。第二台起，把「複製設定」的內容貼到網址欄即可。'),
      h('label', {}, '同步網址', url), h('label', {}, '金鑰', key), err,
      h('div', { class: 'acts' }, cur.url && h('button', { type: 'button', class: 'plain left', onclick: async () => {
        const s = cur.url + '#' + cur.key;
        try { await navigator.clipboard.writeText(s); err.textContent = ''; toast('已複製，請只貼到自己的裝置'); close(); } catch (x) { url.value = s; url.select(); err.textContent = '請手動複製上面的網址欄內容'; }
      } }, '複製設定'), cancel(), h('button', { class: 'go' }, '儲存並同步'))));
  }

  function toast(msg, undo) {
    const old = $('toast'); if (old) old.remove();
    const el = h('div', { id: 'toast', role: 'status' }, msg, undo && h('button', { onclick: () => { undo(); el.remove(); } }, '復原'));
    document.body.append(el); setTimeout(() => el.remove(), undo ? 7000 : 3500);
  }

  // ---------- 啟動 ----------
  $('q').addEventListener('input', e => { q = e.target.value.trim(); render(); });
  $('addBtn').onclick = () => linkDialog();
  $('menuBtn').onclick = menu;
  $('syncBtn').onclick = () => (LF.load().sync ? doSync(true) : syncDialog());
  dlg.addEventListener('click', e => { if (e.target === dlg && !dlg.querySelector('form')) close(); });
  LF.seed();
  LF.onChange(() => {
    render();
    clearTimeout(timer);
    timer = setTimeout(() => { const d = LF.load(); if (d.sync && Object.keys(d.dirty).length && state !== '同步失敗') doSync(); }, 1500);
  });
  addEventListener('storage', render);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { state = ''; render(); doSync(); } });
  render(); doSync();
})();
