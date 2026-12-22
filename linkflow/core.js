/* 連結流程：資料層（網頁、Chrome 擴充功能、APK 共用） */
const LF = (() => {
  'use strict';
  const KEY = 'linkflow-db';
  const native = window.LinkflowNative || null;
  const listeners = [];

  const blank = () => ({ v: 1, items: {}, dirty: {}, since: 0, sync: null });
  function load() {
    const raw = native ? native.load() : localStorage.getItem(KEY);
    if (!raw) return blank();
    return Object.assign(blank(), JSON.parse(raw));
  }
  function store(db) {
    const raw = JSON.stringify(db);
    if (native) { if (!native.save(raw)) throw new Error('寫入手機儲存空間失敗'); }
    else localStorage.setItem(KEY, raw);
  }
  // 每次都重讀再寫，避免兩個視窗（例如主畫面和分享視窗）互相蓋掉
  function update(fn) {
    const db = load();
    const r = fn(db);
    store(db);
    listeners.forEach(f => f());
    return r;
  }
  function put(db, item) {
    const old = db.items[item.id];
    item.u = Math.max(Date.now(), ((old && old.u) || 0) + 1);
    db.items[item.id] = item;
    db.dirty[item.id] = 1;
    return item;
  }

  // ---------- 工具 ----------
  function hash(s) { // cyrb53：同一個網址在每台裝置都得到同一個 id
    let a = 0xdeadbeef, b = 0x41c6ce57;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677);
    }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
  }
  const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const parseTags = s => [...new Set(String(s || '').split(/[,，]/).map(x => x.trim()).filter(Boolean))];
  const isWeb = u => /^https?:\/\/[^\s]+$/i.test(u || '');
  function host(u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } }
  function findUrl(text) {
    const m = String(text || '').match(/https?:\/\/[^\s<>"'，。、！？；：「」『』（）《》【】\u3000]+/i);
    return m ? m[0].replace(/[.,;:!?]+$/, '') : '';
  }

  // 只收認得的欄位，匯入與同步回來的資料都會經過這裡
  function clean(x) {
    if (!x || typeof x !== 'object' || !/^[\w-]{1,64}$/.test(x.id) || !(x.u > 0)) return null;
    const s = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
    const o = { id: x.id, k: x.k, u: +x.u, a: +x.a || +x.u };
    if (x.x) o.x = 1;
    if (x.k === 'l') {
      if (!isWeb(x.url)) return null;
      o.url = s(x.url, 8000); o.t = s(x.t, 1000); o.n = s(x.n, 15000);
      o.tags = Array.isArray(x.tags) ? parseTags(x.tags.join(',')) : [];
      if (x.c) o.c = s(x.c, 3000);
      if (x.f) o.f = s(x.f, 200);
    } else if (x.k === 'f') {
      o.name = s(x.name, 300); o.tag = s(x.tag, 200);
      o.steps = (Array.isArray(x.steps) ? x.steps : []).filter(p => p && typeof p.l === 'string')
        .slice(0, 300).map(p => (p.m ? { l: p.l, m: s(p.m, 100) } : { l: p.l }));
    } else return null;
    return o;
  }
  // 較新的版本勝出；回傳實際採用幾筆
  function merge(db, list, markDirty) {
    let n = 0;
    for (const raw of list) {
      const it = clean(raw);
      if (!it) continue;
      const old = db.items[it.id];
      if (old && old.u >= it.u) continue;
      db.items[it.id] = it;
      if (markDirty) db.dirty[it.id] = 1; else delete db.dirty[it.id];
      n++;
    }
    return n;
  }

  // ---------- 查詢 ----------
  const live = (db, k) => Object.values(db.items).filter(x => x.k === k && !x.x);
  const links = db => live(db, 'l').sort((p, q) => q.a - p.a);
  const flows = (db, tag) => live(db, 'f').filter(f => tag == null || f.tag === tag).sort((p, q) => p.a - q.a);
  const byUrl = (db, url) => live(db, 'l').find(x => x.url === url);
  function tagCounts(db) {
    const m = new Map();
    for (const l of live(db, 'l')) for (const t of l.tags) m.set(t, (m.get(t) || 0) + 1);
    for (const f of live(db, 'f')) if (!m.has(f.tag)) m.set(f.tag, 0);
    return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-Hant'));
  }
  // 同網站用過的 tag 排前面
  function suggestTags(db, url) {
    const h = host(url), near = {};
    if (h) for (const l of live(db, 'l')) if (host(l.url) === h) for (const t of l.tags) near[t] = (near[t] || 0) + 1;
    return tagCounts(db).sort((a, b) => (near[b[0]] || 0) - (near[a[0]] || 0) || b[1] - a[1]).map(x => x[0]);
  }

  // ---------- 修改 ----------
  function saveLink(o) { // {id?, url, t, tags, n}
    return update(db => {
      const old = o.id ? db.items[o.id] : byUrl(db, o.url);
      if (old) return put(db, Object.assign({}, old, o, { id: old.id, x: undefined }));
      let id = 'l' + hash(o.url);
      if (db.items[id] && db.items[id].url !== o.url) id = uid('l');
      return put(db, Object.assign({ k: 'l', a: Date.now(), n: '', tags: [] }, o, { id }));
    });
  }
  function saveFlow(o) {
    return update(db => {
      const old = o.id && db.items[o.id];
      return put(db, Object.assign({ k: 'f', a: Date.now(), steps: [] }, old || {}, o, { id: o.id || uid('f') }));
    });
  }
  function appendStep(flowId, linkId) {
    update(db => {
      const f = db.items[flowId];
      if (f && !f.x) put(db, Object.assign({}, f, { steps: f.steps.concat({ l: linkId }) }));
    });
  }
  const remove = id => update(db => { if (db.items[id]) put(db, Object.assign({}, db.items[id], { x: 1 })); });
  const restore = id => update(db => { if (db.items[id]) put(db, Object.assign({}, db.items[id], { x: undefined })); });
  function renameTag(from, to) {
    update(db => {
      for (const l of live(db, 'l')) if (l.tags.includes(from))
        put(db, Object.assign({}, l, { tags: [...new Set(l.tags.map(t => (t === from ? to : t)))] }));
      for (const f of live(db, 'f')) if (f.tag === from) put(db, Object.assign({}, f, { tag: to }));
    });
  }

  // ---------- 匯入 / 匯出 ----------
  function parseBookmarks(html) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const out = [];
    for (const a of doc.querySelectorAll('dt > a[href]')) {
      const url = a.getAttribute('href');
      if (!isWeb(url)) continue;
      const add = (+a.getAttribute('add_date') || 0) * 1000 || Date.now();
      const dt = a.parentElement, dd = dt.nextElementSibling;
      const h3 = dt.closest('dl') && dt.closest('dl').parentElement.querySelector(':scope > h3');
      const it = {
        id: 'l' + hash(url), k: 'l', url, t: a.textContent.trim(), tags: parseTags(a.getAttribute('tags')),
        n: dd && dd.tagName === 'DD' ? dd.textContent.trim() : '', a: add,
        u: (+a.getAttribute('last_modified') || 0) * 1000 || add,
      };
      const cover = a.getAttribute('data-cover');
      if (cover) it.c = cover;
      if (h3 && h3.textContent !== 'Unsorted') it.f = h3.textContent.trim();
      out.push(it);
    }
    return out;
  }
  function importText(text) {
    let list;
    if (/^\s*\{/.test(text)) list = JSON.parse(text).items || [];
    else {
      const seed = new DOMParser().parseFromString(text, 'text/html').getElementById('seed');
      list = seed ? JSON.parse(seed.textContent).items : parseBookmarks(text);
    }
    if (!Array.isArray(list) || !list.length) throw new Error('檔案裡找不到連結');
    return { total: list.filter(x => !x.x && x.k === 'l').length, changed: update(db => merge(db, list, true)) };
  }
  const exportJson = () => JSON.stringify({ app: 'linkflow', v: 1, items: Object.values(load().items) });
  function exportBookmarks() {
    const e = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const groups = {};
    for (const l of links(load())) (groups[l.f || 'Unsorted'] = groups[l.f || 'Unsorted'] || []).push(l);
    let s = '<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">\n<TITLE>Bookmarks</TITLE>\n<H1>Bookmarks</H1>\n<DL><p>\n';
    for (const g in groups) {
      s += `\t<DT><H3>${e(g)}</H3>\n\t<DL><p>\n`;
      for (const l of groups[g]) {
        s += `\t\t<DT><A HREF="${e(l.url)}" ADD_DATE="${Math.floor(l.a / 1000)}" LAST_MODIFIED="${Math.floor(l.u / 1000)}" TAGS="${e(l.tags.join(','))}" DATA-COVER="${e(l.c || '')}">${e(l.t)}</A>\n`;
        if (l.n) s += `\t\t<DD>${e(l.n)}\n`;
      }
      s += '\t</DL><p>\n';
    }
    return s + '</DL><p>\n';
  }

  // ---------- 同步（Google Apps Script） ----------
  function setSync(url, key) {
    const i = url.indexOf('#');
    if (i > 0) { key = url.slice(i + 1); url = url.slice(0, i); }
    url = url.trim(); key = (key || '').trim();
    if (url && !/^https:\/\/script\.google\.com\/.+\/exec$/.test(url) && !/^http:\/\/(localhost|127\.0\.0\.1):/.test(url))
      throw new Error('網址要是 https://script.google.com/…/exec');
    if (url && !key) throw new Error('請填入金鑰');
    update(db => {
      db.sync = url ? { url, key } : null;
      db.since = 0;
      for (const id in db.items) db.dirty[id] = 1;
    });
  }
  let running = null;
  function sync() { return running || (running = doSync(true).finally(() => { running = null; })); }
  async function doSync(retry) {
    const db = load();
    if (!db.sync) return false;
    const items = Object.keys(db.dirty).map(id => db.items[id]).filter(Boolean);
    const res = await fetch(db.sync.url, {
      method: 'POST', credentials: 'omit',
      body: JSON.stringify({ key: db.sync.key, since: db.since, items }),
    });
    let r;
    try { r = JSON.parse(await res.text()); } catch (e) { throw new Error('同步網址沒有正確回應，請確認部署權限是「任何人」'); }
    if (!r.ok) throw new Error(r.error || '同步失敗');
    const reset = r.rev < db.since; // 雲端試算表被重建過：全部重送
    const now = load();
    if (!now.sync || now.sync.url !== db.sync.url || now.sync.key !== db.sync.key) return false;
    let changed = 0;
    update(d => {
      if (reset) { d.since = 0; for (const id in d.items) d.dirty[id] = 1; return; }
      for (const it of items) if (d.items[it.id] && d.items[it.id].u === it.u) delete d.dirty[it.id];
      changed = merge(d, r.items || [], false);
      d.since = r.rev;
    });
    if (reset && retry) return doSync(false);
    return true;
  }

  // 單檔 HTML 內嵌的資料：已有較新版本或已刪除的不會被蓋回來
  function seed() {
    const el = document.getElementById('seed');
    if (!el || !el.textContent.trim()) return;
    const db = load();
    if (merge(db, JSON.parse(el.textContent).items || [], true)) store(db);
  }

  return {
    load, update, native, isWeb, host, findUrl, parseTags, links, flows, byUrl, tagCounts, suggestTags,
    saveLink, saveFlow, appendStep, remove, restore, renameTag, importText, exportJson, exportBookmarks,
    setSync, sync, seed, onChange: f => listeners.push(f),
  };
})();

/* 建立元素；文字一律用 textContent，不會執行連結標題裡的 HTML */
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const k in props || {}) {
    const v = props[k];
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) el.append(c);
  return el;
}
