/**
 * Jobovići — кабинет. Серверная часть на Google Apps Script.
 * Таблица: «Jobovići — кабинет (база)». Вкладки: Игроки, Матчи, Оценки, События, Вовлечённость, Настройки.
 *
 * Как поставить (один раз, 5 минут):
 * 1. Открой таблицу «Jobovići — кабинет (база)» → Расширения → Apps Script.
 * 2. Вставь этот файл целиком вместо Code.gs, сохрани.
 * 3. Настройки проекта (шестерёнка) → Свойства скрипта → добавь BOT_TOKEN = токен бота от @BotFather.
 * 4. Развернуть → Новое развёртывание → Веб-приложение: «От имени: я», «Доступ: все». Разреши доступ.
 * 5. Скопируй URL веб-приложения в кабинет: Админ → Настройки → «Адрес сервера».
 */

var TABS = { players: 'Игроки', matches: 'Матчи', ratings: 'Оценки', events: 'События', snapshot: 'Вовлечённость', settings: 'Настройки' };
var SESSION_DAYS = 60;

function ss_() { return SpreadsheetApp.getActive() || SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID')); }

function readTab_(name) {
  var sh = ss_().getSheetByName(name);
  if (!sh) return [];
  var v = sh.getDataRange().getValues();
  if (v.length < 2) return [];
  var head = v[0].map(String);
  return v.slice(1).filter(function (r) { return String(r[0]) !== ''; }).map(function (r) {
    var o = {}; head.forEach(function (h, i) { o[h] = r[i] instanceof Date ? Utilities.formatDate(r[i], 'Europe/Belgrade', 'yyyy-MM-dd') : r[i]; }); return o;
  });
}
function appendRow_(name, obj) {
  var sh = ss_().getSheetByName(name);
  var head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
  sh.appendRow(head.map(function (h) { return obj[h] === undefined || obj[h] === null ? '' : obj[h]; }));
}
function upsertRow_(name, keys, obj) {
  var sh = ss_().getSheetByName(name);
  var v = sh.getDataRange().getValues();
  var head = v[0].map(String);
  for (var i = 1; i < v.length; i++) {
    var ok = keys.every(function (k) { return String(v[i][head.indexOf(k)]) === String(obj[k]); });
    if (ok) {
      head.forEach(function (h, c) { if (obj[h] !== undefined) sh.getRange(i + 1, c + 1).setValue(obj[h]); });
      return 'updated';
    }
  }
  appendRow_(name, obj); return 'added';
}

/* ---------- ответы ---------- */
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function err_(m) { return out_({ ok: false, error: m }); }

/* ---------- вход через Telegram ---------- */
function sha256_(s) { return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8); }
function hex_(bytes) { return bytes.map(function (b) { b = (b + 256) % 256; return (b < 16 ? '0' : '') + b.toString(16); }).join(''); }
function checkTelegram_(a) {
  var token = PropertiesService.getScriptProperties().getProperty('BOT_TOKEN');
  if (!token) throw new Error('BOT_TOKEN не задан в свойствах скрипта');
  var keys = Object.keys(a).filter(function (k) { return k !== 'hash'; }).sort();
  var dataCheck = keys.map(function (k) { return k + '=' + a[k]; }).join('\n');
  var secret = sha256_(token);
  var sig = Utilities.computeHmacSignature(Utilities.MacAlgorithm.HMAC_SHA_256, Utilities.newBlob(dataCheck).getBytes(), secret);
  if (hex_(sig) !== String(a.hash).toLowerCase()) throw new Error('Подпись Telegram не сошлась');
  if (Date.now() / 1000 - Number(a.auth_date) > 86400) throw new Error('Вход устарел, войди ещё раз');
}
function findPlayerByTg_(a) {
  var ps = readTab_(TABS.players);
  var id = String(a.id), un = String(a.username || '').replace('@', '').toLowerCase();
  var p = ps.filter(function (p) { return String(p['Telegram id']) === id; })[0];
  if (!p && un) p = ps.filter(function (p) { return String(p['Telegram']).replace('@', '').toLowerCase() === un; })[0];
  return p || null;
}
function newSession_(playerId, role) {
  var tok = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  var store = PropertiesService.getScriptProperties();
  store.setProperty('S:' + tok, JSON.stringify({ id: playerId, role: role, exp: Date.now() + SESSION_DAYS * 86400000 }));
  return tok;
}
function session_(tok) {
  if (!tok) return null;
  var s = PropertiesService.getScriptProperties().getProperty('S:' + tok);
  if (!s) return null; s = JSON.parse(s);
  if (s.exp < Date.now()) return null;
  return s;
}

/* ---------- данные ---------- */
function dataFor_(sess) {
  var players = readTab_(TABS.players), ratings = readTab_(TABS.ratings), events = readTab_(TABS.events);
  var me = sess ? sess.id : null, role = sess ? sess.role : 'guest';
  var full = role === 'admin' || role === 'coach';
  ratings = ratings.map(function (r) {
    var o = {};
    for (var k in r) o[k] = r[k];
    if (!full && r['Игрок'] !== me) { delete o['Самооценка']; delete o['Комментарий тренера']; }
    return o;
  });
  if (!full) events = events.filter(function (e) { return e['Игрок'] === me; });
  players = players.map(function (p) { var o = {}; for (var k in p) o[k] = p[k]; if (!full) { delete o['Telegram id']; } return o; });
  return { ok: true, me: me, role: role, players: players, matches: readTab_(TABS.matches), ratings: ratings, events: events,
    engagementSnapshot: readTab_(TABS.snapshot), settings: settingsObj_(), generatedAt: new Date().toISOString() };
}
function settingsObj_() {
  var o = {}; readTab_(TABS.settings).forEach(function (r) { o[r['Ключ']] = r['Значение']; }); delete o.BOT_TOKEN; return o;
}

function doGet(e) {
  try {
    var p = e.parameter || {};
    if (p.action === 'ping') return out_({ ok: true, now: new Date().toISOString(), bot: settingsObj_().botName || '' });
    var sess = session_(p.token);
    return out_(dataFor_(sess));
  } catch (x) { return err_(String(x.message || x)); }
}

function doPost(e) {
  try {
    var body = JSON.parse(e.postData.contents || '{}');
    var action = body.action;
    if (action === 'login') {
      checkTelegram_(body.auth);
      var p = findPlayerByTg_(body.auth);
      if (!p) return err_('Тебя нет в списке игроков. Напиши менеджеру: ' + (body.auth.username ? '@' + body.auth.username : body.auth.id));
      if (!String(p['Telegram id'])) upsertRow_(TABS.players, ['id'], { id: p.id, 'Telegram id': String(body.auth.id) });
      var tok = newSession_(p.id, String(p['Роль'] || 'player'));
      return out_({ ok: true, token: tok, me: p.id, role: String(p['Роль'] || 'player') });
    }
    var sess = session_(body.token);
    if (!sess) return err_('Нужно войти заново');
    var role = sess.role;
    if (action === 'saveRating') {
      if (role !== 'coach' && role !== 'admin') return err_('Оценки ставит тренер или админ');
      var r = body.rating;
      r['Матч'] = r['Матч'] || ''; r['Игрок'] = r['Игрок'] || '';
      if (!r['Матч'] || !r['Игрок']) return err_('Нужны матч и игрок');
      return out_({ ok: true, result: upsertRow_(TABS.ratings, ['Матч', 'Игрок'], r) });
    }
    if (action === 'saveSelf') {
      var r2 = { 'Матч': body.match, 'Игрок': sess.id, 'Самооценка': Number(body.self) };
      return out_({ ok: true, result: upsertRow_(TABS.ratings, ['Матч', 'Игрок'], r2) });
    }
    if (action === 'saveMatch') {
      if (role !== 'admin' && role !== 'coach') return err_('Матчи ведёт админ');
      return out_({ ok: true, result: upsertRow_(TABS.matches, ['Код'], body.match) });
    }
    if (action === 'saveEvents') {
      if (role !== 'admin' && role !== 'coach') return err_('Посещаемость отмечает админ или тренер');
      var n = 0; (body.events || []).forEach(function (ev) { upsertRow_(TABS.events, ['Дата', 'Тип', 'Игрок'], ev); n++; });
      return out_({ ok: true, saved: n });
    }
    if (action === 'savePlayer') {
      if (role !== 'admin') return err_('Игроков ведёт админ');
      return out_({ ok: true, result: upsertRow_(TABS.players, ['id'], body.player) });
    }
    if (action === 'saveSetting') {
      if (role !== 'admin') return err_('Настройки меняет админ');
      return out_({ ok: true, result: upsertRow_(TABS.settings, ['Ключ'], { 'Ключ': body.key, 'Значение': body.value }) });
    }
    return err_('Неизвестное действие: ' + action);
  } catch (x) { return err_(String(x.message || x)); }
}
