/**
 * 連結流程：同步後端（Google Apps Script）
 * 1. 執行一次 setup()，在執行紀錄取得金鑰
 * 2. 部署 > 新增部署作業 > 網頁應用程式：執行身分「我」、存取權「任何人」
 * 3. 把 /exec 網址和金鑰填進網頁、手機 App、擴充功能的「同步設定」
 */
const HEAD = ['id', 'rev', '更新時間', '類型', '標題', '網址', 'Tag', '已刪除', '資料（請勿修改）'];

function setup() {
  const p = PropertiesService.getScriptProperties();
  if (!p.getProperty('SHEET_ID')) {
    const ss = SpreadsheetApp.create('連結流程資料');
    const sh = ss.getSheets()[0];
    sh.getRange(1, 1, 1, HEAD.length).setValues([HEAD]);
    sh.setFrozenRows(1);
    p.setProperty('SHEET_ID', ss.getId());
  }
  if (!p.getProperty('KEY')) p.setProperty('KEY', (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''));
  Logger.log('金鑰：' + p.getProperty('KEY'));
  Logger.log('試算表：https://docs.google.com/spreadsheets/d/' + p.getProperty('SHEET_ID'));
}

function doPost(e) {
  try {
    const req = JSON.parse(e.postData.contents);
    const p = PropertiesService.getScriptProperties();
    const key = p.getProperty('KEY');
    if (!key || req.key !== key) return reply({ ok: false, error: '金鑰不正確' });
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      return reply(sync(SpreadsheetApp.openById(p.getProperty('SHEET_ID')).getSheets()[0], req));
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return reply({ ok: false, error: String(err.message || err) });
  }
}

function sync(sh, req) {
  const n = sh.getLastRow() - 1;
  const rows = n > 0 ? sh.getRange(2, 1, n, HEAD.length).getValues() : [];
  const at = {};
  let rev = 0;
  rows.forEach((r, i) => { at[r[0]] = i; rev = Math.max(rev, Number(r[1])); });

  const mine = {};
  let changed = false;
  (Array.isArray(req.items) ? req.items : []).forEach(it => {
    if (!it || !/^[\w-]{1,64}$/.test(it.id) || !(it.u > 0)) return;
    const json = JSON.stringify(it);
    if (json.length > 49000) throw new Error('這筆資料太長，無法同步：' + (it.t || it.name));
    const i = at[it.id];
    if (i !== undefined && JSON.parse(rows[i][8]).u >= it.u) return; // 雲端的比較新
    const row = [it.id, ++rev, '', '', '', '', '', '', json];
    if (i === undefined) { at[it.id] = rows.length; rows.push(row); } else rows[i] = row;
    mine[it.id] = true;
    changed = true;
  });
  if (changed) {
    sh.getRange(2, 1, rows.length, HEAD.length).setValues(rows.map(display));
    SpreadsheetApp.flush();
  }
  const since = Number(req.since) || 0;
  return { ok: true, rev: rev, items: rows.filter(r => r[1] > since && !mine[r[0]]).map(r => JSON.parse(r[8])) };
}

// 給人看的欄位一律由「資料」欄重新產生
function display(r) {
  const it = JSON.parse(r[8]), flow = it.k === 'f';
  return [r[0], r[1], new Date(it.u), flow ? '流程' : '連結', text(flow ? it.name : it.t), text(it.url),
    text(flow ? it.tag : (it.tags || []).join(',')), it.x ? '是' : '', r[8]];
}

// 避免以 = + - @ 開頭的標題被試算表當成公式
function text(s) {
  s = String(s == null ? '' : s);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function reply(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
