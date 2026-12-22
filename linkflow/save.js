/* 連結流程：快速儲存（擴充功能彈出視窗、Android 分享畫面共用） */
(async () => {
  'use strict';
  const $ = id => document.getElementById(id);
  const p = new URLSearchParams(location.search);
  const picked = new Set(), intoFlow = new Set();
  let url = p.get('url') || LF.findUrl(p.get('text')), title = p.get('title') || '';
  const ext = window.chrome && chrome.tabs;
  if (ext && !location.search) {
    document.body.classList.add('popup');
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab && LF.isWeb(tab.url)) { url = tab.url; title = tab.title || ''; }
  }
  if (!title && p.get('text')) title = p.get('text').replace(url, '').trim().split('\n')[0].slice(0, 200);
  $('url').value = url; $('t').value = title;

  const old = LF.byUrl(LF.load(), url);
  if (old) { $('head').textContent = '已存過，更新 tag'; $('t').value = old.t; old.tags.forEach(t => picked.add(t)); }
  if (!url) $('err').textContent = '沒有找到網址，請貼上連結';

  function draw() {
    const db = LF.load(), w = $('tagq').value.trim(), all = LF.suggestTags(db, $('url').value);
    const list = [...new Set([...picked, ...all])].filter(t => picked.has(t) || t.toLowerCase().includes(w.toLowerCase()));
    const chip = (name, on, f) => h('button', { type: 'button', class: 'tag', 'aria-pressed': String(on), onclick: f }, name);
    const flip = (set, x) => () => { set.has(x) ? set.delete(x) : set.add(x); if (set === picked) $('tagq').value = ''; draw(); };
    $('tags').replaceChildren(...(w && !all.includes(w) && !picked.has(w) ? [chip('＋ 新增「' + w + '」', false, addTyped)] : []),
      ...list.map(t => chip(t, picked.has(t), flip(picked, t))));
    const flows = LF.flows(db).filter(f => picked.has(f.tag));
    for (const id of intoFlow) if (!flows.some(f => f.id === id)) intoFlow.delete(id);
    $('flowBox').hidden = !flows.length;
    $('flows').replaceChildren(...flows.map(f => chip(f.name, intoFlow.has(f.id), flip(intoFlow, f.id))));
  }
  function addTyped() { LF.parseTags($('tagq').value).forEach(t => picked.add(t)); $('tagq').value = ''; draw(); }
  $('tagq').addEventListener('input', draw);
  $('url').addEventListener('change', draw);
  $('tagq').addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.isComposing && $('tagq').value.trim()) { e.preventDefault(); addTyped(); }
  });
  $('lib').onclick = async () => {
    if (LF.native) LF.native.openLibrary();
    else if (ext) { await chrome.tabs.create({ url: chrome.runtime.getURL('index.html') }); window.close(); }
    else location.href = 'index.html';
  };
  $('form').addEventListener('submit', async e => {
    e.preventDefault();
    addTyped();
    const u = $('url').value.trim();
    if (!LF.isWeb(u)) { $('err').textContent = '網址要以 http:// 或 https:// 開頭'; return; }
    try {
      const l = LF.saveLink({ url: u, t: $('t').value.trim() || LF.host(u), tags: [...picked] });
      intoFlow.forEach(id => LF.appendStep(id, l.id));
    } catch (x) { $('err').textContent = '儲存失敗：' + x.message; return; }
    $('ok').disabled = true;
    const wait = ms => new Promise(r => setTimeout(r, ms));
    if (LF.load().sync) {
      $('ok').textContent = '已儲存，同步中…';
      // 沒同步完也沒關係：下次開啟連結庫會補送
      const ok = await Promise.race([LF.sync().catch(() => false), wait(6000)]);
      $('ok').textContent = ok ? '已儲存並同步' : '已儲存，稍後再同步';
    } else $('ok').textContent = '已儲存';
    await wait(600);
    if (LF.native) LF.native.done(); else window.close();
  });
  draw();
})();
