/**
 * 期末考拼字衝刺：跨裝置同步後端
 * 部署：部署 → 新增部署作業 → 類型「網頁應用程式」
 *   執行身分：我　／　誰可以存取：所有人
 * 資料存在你 Google 雲端硬碟的 vocab_sync_*.json（每個孩子一個檔）。
 */
const SYNC_KEY = 'houde-final-2027';

function doGet(e) {
  const p = e.parameter || {};
  return out_(handle_(p.kid, p.key, null));
}

function doPost(e) {
  let b = {};
  try { b = JSON.parse(e.postData.contents); } catch (err) { return out_({ ok: false, error: 'bad json' }); }
  return out_(handle_(b.kid, b.key, b.data));
}

function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function handle_(kid, key, data) {
  if (key !== SYNC_KEY) return { ok: false, error: 'key' };
  if (!/^[a-z0-9_]{1,30}$/.test(kid || '')) return { ok: false, error: 'kid' };
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const f = file_(kid);
    let cur = {};
    try { cur = JSON.parse(f.getBlob().getDataAsString() || '{}'); } catch (err) { cur = {}; }
    if (data) {
      cur = merge_(cur, data);
      f.setContent(JSON.stringify(cur));
    }
    return { ok: true, data: cur, saved: Date.now() };
  } finally {
    lock.releaseLock();
  }
}

function file_(kid) {
  const name = 'vocab_sync_' + kid + '.json';
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty(name);
  if (id) { try { return DriveApp.getFileById(id); } catch (err) {} }
  const f = DriveApp.createFile(name, '{}', MimeType.PLAIN_TEXT);
  props.setProperty(name, f.getId());
  return f;
}

/** 合併兩份進度：熟練度取較新、歷史紀錄聯集（不會因任何一台裝置清空而消失）、每天進度取完成或較新 */
function merge_(a, b) {
  const o = { name: b.name || a.name || '', mast: {}, hist: [], best: {}, plan: {}, del: [] };
  const del = new Set([].concat(a.del || [], b.del || []).map(String));
  o.del = Array.from(del).slice(-1000);
  const A = a.mast || {}, B = b.mast || {};
  new Set(Object.keys(A).concat(Object.keys(B))).forEach(function (k) {
    const x = A[k], y = B[k];
    o.mast[k] = !x ? y : !y ? x : ((y.t || 0) > (x.t || 0) ? y : x);
  });
  const by = {};
  [].concat(a.hist || [], b.hist || []).forEach(function (r) {
    if (!r || r.id == null) return;
    const old = by[r.id];
    if (!old || (old.log || []).length < (r.log || []).length) by[r.id] = r;
  });
  o.hist = Object.keys(by).map(function (k) { return by[k]; })
    .filter(function (r) { return !del.has(String(r.id)); })
    .sort(function (x, y) { return x.id - y.id; }).slice(-500);
  const ba = a.best || {}, bb = b.best || {};
  new Set(Object.keys(ba).concat(Object.keys(bb))).forEach(function (k) { o.best[k] = Math.max(ba[k] || 0, bb[k] || 0); });
  const pa = a.plan || {}, pb = b.plan || {};
  new Set(Object.keys(pa).concat(Object.keys(pb))).forEach(function (k) {
    const x = pa[k], y = pb[k];
    o.plan[k] = !x ? y : !y ? x : (y.done && !x.done) ? y : (x.done && !y.done) ? x : ((y.t || 0) > (x.t || 0) ? y : x);
  });
  return o;
}
