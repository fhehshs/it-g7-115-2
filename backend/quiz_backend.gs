/**
 * 資訊科技 7 年級第二學期：隨堂測驗登入、批改與分數紀錄的後台
 *
 * 這個專案要放三個檔案（③ factcheck.gs 是「AI 說的是真的嗎？」查證遊戲，含答案，也不上傳）：
 *   ① 本檔 quiz_backend.gs（程式，不含答案）
 *   ② quiz_answers.gs（答案與解析；在網站資料夾執行 python make_answers.py 產生，只放在老師電腦，不上傳 GitHub）
 *
 * 第一次設定：
 *   1. 開一份新的 Google 試算表 → 上方選單「擴充功能」→「Apps Script」
 *   2. 刪掉原本的內容，貼上本檔全部內容；左邊「檔案」旁的 ＋ →「指令碼」，命名 quiz_answers，貼上 quiz_answers.gs 全部內容；存檔
 *   3. 上方選 setup → 執行（第一次會要求授權）→ 回到試算表，會多出「名冊」「成績總表」「作答明細」
 *   4. 把 班級、座號、姓名、學號 四欄貼到「名冊」的 A2 開始的位置（跟九年級一樣的順序）
 *   5. 回到 Apps Script，右上角「部署」→「新增部署作業」→ 類型選「網頁應用程式」
 *        執行身分：我　　誰可以存取：任何人
 *   6. 複製結尾是 /exec 的網址，貼到網站的 content/config.py（QUIZ_API_URL），重跑 make_static.py
 *
 * 之後如果修改程式或測驗題目：重新產生並貼上 quiz_answers.gs →「部署」→「管理部署作業」→ 編輯 → 版本選「新版本」。
 *
 * 老師管理：重新整理試算表後，上方會出現「📝 隨堂測驗」選單。
 *   重設密碼：先在「名冊」選取學生的列，再選「重設密碼」，學生下次登入時自己重新設定。
 *   「每人每章」「各題答錯統計」兩個分頁要從選單按一下才會更新（避免全班送出時拖慢速度）。
 *
 *   姓名改了或之後才貼上：選單「🪪 依名冊更新姓名」，會把「成績總表」「作答明細」的姓名補成一致。
 *
 * 誰看得到什麼：學生只看得到自己的分數，後台不會把姓名回傳給網頁。姓名、學號只在這份試算表，請不要分享出去。
 */
const TRY = 5, LOCK_SEC = 600;            // 密碼連續錯 5 次，鎖 10 分鐘
const DONE_SEC = 21600;                    // 同一次送出（網路重送）6 小時內只算一次
const ROSTER_HEAD = ['班級', '座號', '姓名', '學號', '密碼（系統用，清空＝重設）', '最後上線'];
const R = { cls: 0, seat: 1, name: 2, id: 3, pin: 4, last: 5 };
const SUM_HEAD = ['班級', '座號', '姓名', '學號', '章', '測驗', '測驗名稱', '題數', '第一次分數', '最高分數', '作答次數', '最後作答'];
const S = { cls: 0, seat: 1, name: 2, id: 3, ch: 4, quiz: 5, title: 6, n: 7, first: 8, best: 9, tries: 10, last: 11 };
const LOG_HEAD = ['時間', '班級', '座號', '姓名', '學號', '章', '測驗', '測驗名稱', '得分', '題數', '第幾次', '每題作答', '送出編號'];
const L = { name: 3, id: 4, ch: 5, quiz: 6, tries: 10, marks: 11 };

function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  PropertiesService.getScriptProperties().setProperty('SHEET_ID', ss.getId());
  [['名冊', ROSTER_HEAD], ['成績總表', SUM_HEAD], ['作答明細', LOG_HEAD]].forEach(([name, head]) => {
    if (ss.getSheetByName(name)) return;
    const sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, head.length).setValues([head]);
    sh.setFrozenRows(1);
  });
  const first = ss.getSheets()[0];
  if (first.getName() !== '名冊' && first.getLastRow() === 0 && ss.getSheets().length > 3) ss.deleteSheet(first);
  Logger.log('完成！請把 班級、座號、姓名、學號 貼到「名冊」的 A2。測驗共 ' + Object.keys(ANSWERS).length + ' 份。');
}

function book() { return SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID')); }
function hash(id, pin) {
  return 'p:' + Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'g7quiz115|' + id + '|' + pin));
}
function locked(f) {
  const lock = LockService.getScriptLock(); lock.waitLock(25000);
  try { const x = f(); SpreadsheetApp.flush(); return x; } finally { lock.releaseLock(); }
}

/* ───── 老師管理選單 ───── */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('📝 隨堂測驗')
    .addItem('🔑 選取的學生：重設密碼', 'resetPin')
    .addItem('🪪 依名冊更新姓名', 'fillNames')
    .addSeparator()
    .addItem('📊 更新「每人每章」', 'makeByChapter')
    .addItem('📉 更新「各題答錯統計」', 'makeWrongStats')
    .addSeparator()
    .addItem('📢 查證遊戲：公布答案', 'fcReveal')
    .addItem('🏆 查證遊戲：排行榜（含姓名）', 'fcBoardSheet')
    .addToUi();
}

function resetPin() {
  const ui = SpreadsheetApp.getUi(), sh = SpreadsheetApp.getActiveSheet();
  if (sh.getName() !== '名冊') { ui.alert('請先到「名冊」分頁，選取學生的列。'); return; }
  const at = {};
  sh.getActiveRangeList().getRanges().forEach(g => {
    for (let n = g.getRow(); n < g.getRow() + g.getNumRows() && n <= sh.getLastRow(); n++) if (n > 1) at[n] = 1;
  });
  const list = Object.keys(at).map(Number);
  if (!list.length) { ui.alert('請先選取學生的列，再選一次。'); return; }
  const who = list.map(n => { const r = sh.getRange(n, 1, 1, 2).getValues()[0]; return r[0] + ' 班 ' + r[1] + ' 號'; });
  if (ui.alert('要重設這 ' + list.length + ' 位學生的密碼嗎？', who.slice(0, 20).join('、') + (who.length > 20 ? '……' : '') +
      '\n\n他們下次登入時會自己設定新密碼，分數不會改變。', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  const cache = CacheService.getScriptCache();
  locked(() => list.forEach(n => {
    sh.getRange(n, R.pin + 1).setValue('');
    cache.remove('try-' + String(sh.getRange(n, R.id + 1).getValue()).trim());
  }));
}

/** 貼上或修改「名冊」的姓名後執行：依學號把「成績總表」「作答明細」的姓名補成一致 */
function fillNames() {
  const ss = book(), name = {};
  ss.getSheetByName('名冊').getDataRange().getValues().slice(1).forEach(r => { name[String(r[R.id]).trim()] = r[R.name]; });
  let n = 0;
  locked(() => [['成績總表', S.name, S.id], ['作答明細', L.name, L.id]].forEach(([sheet, nc, ic]) => {
    const sh = ss.getSheetByName(sheet), last = sh.getLastRow();
    if (last < 2) return;
    const rows = sh.getRange(2, 1, last - 1, Math.max(nc, ic) + 1).getValues();
    const col = rows.map(r => { const x = name[String(r[ic]).trim()]; if (x !== undefined && x !== r[nc]) n++; return [x !== undefined ? x : r[nc]]; });
    sh.getRange(2, nc + 1, col.length, 1).setValues(col);
  }));
  SpreadsheetApp.getUi().alert('完成', '更新了 ' + n + ' 筆姓名。', SpreadsheetApp.getUi().ButtonSet.OK);
}

/** 每人每章：每位學生一列，每章一欄＝這章各測驗「最高分數」加總／題數 */
function makeByChapter() {
  const ss = book();
  const roster = ss.getSheetByName('名冊').getDataRange().getValues().slice(1).filter(r => String(r[R.id]).trim());
  const rows = ss.getSheetByName('成績總表').getDataRange().getValues().slice(1);
  const chs = [...new Set(Object.keys(ANSWERS).map(k => Number(k.split('/')[0])))].sort((a, b) => a - b);
  const full = {};
  Object.keys(ANSWERS).forEach(k => { const c = Number(k.split('/')[0]); full[c] = (full[c] || 0) + ANSWERS[k].a.length; });
  const best = {}, done = {};
  rows.forEach(r => {
    const id = String(r[S.id]).trim(), c = Number(r[S.ch]);
    best[id + '|' + c] = (best[id + '|' + c] || 0) + (Number(r[S.best]) || 0);
    done[id] = (done[id] || 0) + 1;
  });
  const head = ['班級', '座號', '姓名', '學號'].concat(chs.map(c => '第 ' + c + ' 章（' + full[c] + ' 題）'), ['完成測驗數（共 ' + Object.keys(ANSWERS).length + '）']);
  const out = roster.map(r => {
    const id = String(r[R.id]).trim();
    return [r[R.cls], r[R.seat], r[R.name], id].concat(chs.map(c => best[id + '|' + c] || 0), [done[id] || 0]);
  });
  const sh = ss.getSheetByName('每人每章') || ss.insertSheet('每人每章');
  sh.clearContents();
  sh.getRange(1, 1, out.length + 1, head.length).setValues([head].concat(out));
  sh.setFrozenRows(1);
  sh.getRange(1, 1, 1, head.length).setNote('更新時間：' + Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd HH:mm') + '\n分數＝這章每份測驗的「最高分數」加總');
}

/** 各題答錯統計：每一題答錯的人數（只算每人第一次作答）與答錯的總次數 */
function makeWrongStats() {
  const ss = book();
  const log = ss.getSheetByName('作答明細').getDataRange().getValues().slice(1);
  const st = {};
  Object.keys(ANSWERS).forEach(k => {
    const q = ANSWERS[k];
    st[k] = q.a.map(() => ({ firstWrong: 0, firstAll: 0, wrong: 0, all: 0 }));
  });
  log.forEach(r => {
    const k = r[L.ch] + '/' + r[L.quiz], marks = String(r[L.marks]).split(' ');
    if (!st[k]) return;
    const firstTry = Number(r[L.tries]) === 1;
    marks.forEach((m, i) => {
      if (!st[k][i]) return;
      const bad = m.indexOf('✘') >= 0;
      st[k][i].all++; if (bad) st[k][i].wrong++;
      if (firstTry) { st[k][i].firstAll++; if (bad) st[k][i].firstWrong++; }
    });
  });
  const out = [];
  Object.keys(st).forEach(k => st[k].forEach((x, i) => {
    out.push([Number(k.split('/')[0]), k.split('/')[1], ANSWERS[k].t, i + 1, ANSWERS[k].q[i],
      x.firstAll, x.firstWrong, x.firstAll ? x.firstWrong / x.firstAll : '', x.wrong, x.all]);
  }));
  out.sort((a, b) => (Number(b[7]) || 0) - (Number(a[7]) || 0));
  const head = ['章', '測驗', '測驗名稱', '第幾題', '題目', '第一次作答人數', '第一次答錯人數', '第一次答錯率', '答錯總次數', '作答總次數'];
  const sh = ss.getSheetByName('各題答錯統計') || ss.insertSheet('各題答錯統計');
  sh.clearContents();
  sh.getRange(1, 1, out.length + 1, head.length).setValues([head].concat(out));
  if (out.length) sh.getRange(2, 8, out.length, 1).setNumberFormat('0%');
  sh.setFrozenRows(1);
}

/* ───── 學生端 ───── */
function doGet() { return ContentService.createTextOutput('7 年級隨堂測驗後台運作中（共 ' + Object.keys(ANSWERS).length + ' 份測驗）'); }

function doPost(e) {
  let out;
  try { out = handle(JSON.parse(e.postData.contents)); }
  catch (err) { console.error(err); out = { ok: false, msg: '後台忙碌中，請再按一次。', retry: true }; }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function handle(q) {
  if (q.act === 'check') {  // 沒登入的練習：只批改，不記錄
    const g = grade(q);
    return g.err ? { ok: false, msg: g.err } : { ok: true, results: g.results, score: g.score, total: g.total };
  }
  const id = String(q.id || '').trim(), pin = String(q.pin || '');
  if (!/^[A-Za-z0-9]{4,12}$/.test(id)) return { ok: false, msg: '請輸入學號。' };
  if (!/^\d{4}$/.test(pin)) return { ok: false, msg: '密碼是 4 個數字。' };
  const ss = book(), roster = ss.getSheetByName('名冊');
  const rows = roster.getDataRange().getValues().slice(1);
  const i = rows.findIndex(r => String(r[R.id]).trim() === id);
  if (i < 0) return { ok: false, msg: '找不到這個學號，請再確認一次。' };
  const me = rows[i];
  const who = check(roster, i, me, id, pin, q.act);
  if (who) return who;
  if (q.act === 'submit') return submit(ss, me, id, q);
  if (q.act === 'fcsubmit' || q.act === 'fcboard') return factcheck(ss, me, id, q);  // 查證遊戲：factcheck.gs
  roster.getRange(i + 2, R.last + 1).setValue(new Date());
  return { ok: true, records: records(ss, id) };
}

/** 檢查密碼；第一次登入（或老師重設後）由學生自己設定。回傳 null 代表通過 */
function check(roster, i, me, id, pin, act) {
  const cache = CacheService.getScriptCache(), key = 'try-' + id;
  if (!me[R.pin]) {
    if (act !== 'setpin') return { ok: false, first: true, msg: '第一次登入：請設定自己的 4 位數密碼，再輸入一次確認。' };
    if (/^(\d)\1{3}$/.test(pin) || pin === '1234' || pin === id.slice(-4)) return { ok: false, first: true, msg: '這組密碼太好猜了，換一組吧！' };
    return locked(() => {
      const cell = roster.getRange(i + 2, R.pin + 1);
      if (cell.getValue()) return { ok: false, msg: '這個學號剛剛已經設定過密碼了，請用那組密碼登入。' };
      cell.setValue(hash(id, pin));
      return null;
    });
  }
  const n = Number(cache.get(key)) || 0;
  if (n >= TRY) return { ok: false, msg: '密碼錯了好幾次，請 10 分鐘後再試，或請老師重設。' };
  if (me[R.pin] !== hash(id, pin)) {
    cache.put(key, String(n + 1), LOCK_SEC);
    return { ok: false, msg: n + 1 >= TRY ? '密碼錯了 5 次，請 10 分鐘後再試，或請老師重設。' : '密碼不對，再想想看。忘記了可以請老師重設。' };
  }
  if (n) cache.remove(key);
  return null;
}

/** 批改：答案只在後台。回傳每題對錯、正確答案與解析 */
function grade(q) {
  const key = Number(q.ch) + '/' + String(q.quiz || ''), ans = ANSWERS[key];
  if (!ans) return { err: '找不到這份測驗，請重新整理頁面。' };
  const picks = Array.isArray(q.picks) ? q.picks : [];
  if (picks.length !== ans.a.length) return { err: '作答資料不完整，請重新整理頁面再做一次。' };
  let score = 0;
  const results = ans.a.map((a, k) => {
    const p = Number.isInteger(picks[k]) ? picks[k] : -1, ok = p === a;
    if (ok) score++;
    return { ok: ok, answer: a, explain: ans.e[k] };
  });
  return { key: key, ans: ans, picks: picks, results: results, score: score, total: ans.a.length };
}

/** 記錄一次作答：作答明細加一列，成績總表更新這位學生這份測驗的那一列 */
function submit(ss, me, id, q) {
  const g = grade(q);
  if (g.err) return { ok: false, msg: g.err };
  const sub = String(q.sub || '');
  if (!/^[a-z0-9]{8,24}$/.test(sub)) return { ok: false, msg: '作答資料不完整，請重新整理頁面再做一次。' };
  const cache = CacheService.getScriptCache(), dupKey = 'sub-' + id + '-' + sub;
  const seen = cache.get(dupKey);
  if (seen) return JSON.parse(seen);  // 網路重送的同一次作答，不重複計算
  const marks = g.results.map((x, k) => (k + 1) + (x.ok ? '✔' : '✘' + (g.picks[k] >= 0 && Number.isInteger(g.picks[k]) ? '選' + 'ABCDEFGH'[g.picks[k]] : '未答'))).join(' ');
  const out = locked(() => {
    const again = cache.get(dupKey);
    if (again) return JSON.parse(again);
    const sum = ss.getSheetByName('成績總表'), now = new Date();
    const last = sum.getLastRow();
    const keys = last > 1 ? sum.getRange(2, S.id + 1, last - 1, 3).getValues() : [];
    const k = keys.findIndex(r => String(r[0]).trim() === id && Number(r[1]) === Number(q.ch) && String(r[2]) === String(q.quiz));
    let rec;
    if (k < 0) {
      rec = [me[R.cls], me[R.seat], me[R.name], id, Number(q.ch), String(q.quiz), g.ans.t, g.total, g.score, g.score, 1, now];
      sum.appendRow(rec);
    } else {
      const cell = sum.getRange(k + 2, 1, 1, SUM_HEAD.length);
      rec = cell.getValues()[0];
      rec[S.best] = Math.max(Number(rec[S.best]) || 0, g.score);
      rec[S.tries] = (Number(rec[S.tries]) || 0) + 1;
      rec[S.last] = now;
      rec[S.name] = me[R.name];
      cell.setValues([rec]);
    }
    ss.getSheetByName('作答明細').appendRow([now, me[R.cls], me[R.seat], me[R.name], id, Number(q.ch), String(q.quiz), g.ans.t,
      g.score, g.total, rec[S.tries], marks, sub]);
    const reply = { ok: true, saved: true, results: g.results, score: g.score, total: g.total,
      record: { first: Number(rec[S.first]), best: Number(rec[S.best]), tries: Number(rec[S.tries]), total: g.total } };
    cache.put(dupKey, JSON.stringify(reply), DONE_SEC);
    return reply;
  });
  return out;
}

/** 這位學生做過的測驗：{ '3/q1': { first, best, tries, total } } */
function records(ss, id) {
  const sh = ss.getSheetByName('成績總表'), last = sh.getLastRow(), out = {};
  if (last < 2) return out;
  sh.getRange(2, 1, last - 1, SUM_HEAD.length).getValues().forEach(r => {
    if (String(r[S.id]).trim() !== id) return;
    out[Number(r[S.ch]) + '/' + r[S.quiz]] = { first: Number(r[S.first]), best: Number(r[S.best]), tries: Number(r[S.tries]), total: Number(r[S.n]) };
  });
  return out;
}
