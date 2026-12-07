// ระบบแสดงระยะเวลาของผู้รับบริการ OPD
const express = require('express');
const path = require('path');
const crypto = require('crypto');
const config = require('./server/config');
const db = require('./server/db');
const bms = require('./server/bms');
const Q = require('./server/queries');
const IPD = require('./server/ipd');
const NCD = require('./server/ncd');

const PORT = 3502;
const SESSION_HOURS = 12;
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '100kb' }));

// ---------------- sessions (in-memory) ----------------
const sessions = new Map(); // sid -> { user, kind: 'db'|'bms', conn, exp }
function newSession(data) {
  const sid = crypto.randomBytes(32).toString('hex');
  sessions.set(sid, { ...data, exp: Date.now() + SESSION_HOURS * 3600e3 });
  return sid;
}
function getSession(req) {
  const m = (req.headers.authorization || '').match(/^Bearer\s+(\S+)$/i);
  if (!m) return null;
  const s = sessions.get(m[1]);
  if (!s) return null;
  if (s.exp < Date.now()) { sessions.delete(m[1]); return null; }
  return s;
}
setInterval(() => {
  const now = Date.now();
  for (const [k, s] of sessions) if (s.exp < now) sessions.delete(k);
}, 600e3).unref();

// ---------------- login rate limit ----------------
const fails = new Map();
function tooManyFails(ip) {
  const f = fails.get(ip);
  return f && f.count >= 10 && Date.now() - f.first < 5 * 60e3;
}
function addFail(ip) {
  const f = fails.get(ip);
  if (!f || Date.now() - f.first > 5 * 60e3) fails.set(ip, { count: 1, first: Date.now() });
  else f.count++;
}

// ---------------- helpers ----------------
const wrap = (fn) => (req, res) =>
  Promise.resolve(fn(req, res)).catch((e) => {
    console.error('[error]', e.message);
    res.status(e.status || 500).json({ ok: false, message: e.message || 'เกิดข้อผิดพลาด' });
  });

function mergeDb(input) {
  const saved = config.load().db;
  const d = input || {};
  const type = d.type === 'postgresql' ? 'postgresql' : 'mysql';
  return {
    type,
    host: String(d.host || '').trim(),
    port: Number(d.port) || (type === 'postgresql' ? 5432 : 3306),
    database: String(d.database || '').trim(),
    user: String(d.user || '').trim(),
    // ช่องรหัสผ่านว่าง = ใช้รหัสผ่านที่บันทึกไว้เดิม
    password: d.password ? String(d.password) : saved.password || '',
  };
}

function runnerFor(session) {
  if (session && session.kind === 'bms') return (sql, params) => bms.executeSql(session.conn, sql, params);
  const cfg = config.load();
  if (!config.isDbConfigured(cfg)) throw Object.assign(new Error('ยังไม่ได้ตั้งค่าการเชื่อมต่อฐานข้อมูล'), { status: 503 });
  return (sql, params) => db.query(cfg.db, sql, params);
}

async function readHospcode(run) {
  const rows = await run('SELECT hospitalcode FROM opdconfig LIMIT 1');
  return rows[0] ? String(rows[0].hospitalcode || '').trim() : '';
}

// ---------------- ข้อมูลแสดงหน้า login (ชื่อโรงพยาบาล + สถานะการเชื่อมต่อ) ----------------
let infoCache = { key: '', at: 0, data: null };
app.get('/api/info', wrap(async (req, res) => {
  const cfg = config.load();
  if (!config.isDbConfigured(cfg)) return res.json({ ok: true, configured: false });
  const key = JSON.stringify(cfg.db);
  if (infoCache.key === key && Date.now() - infoCache.at < 5 * 60e3) return res.json(infoCache.data);
  const data = { ok: true, configured: true, type: cfg.db.type, host: cfg.db.host, connected: false, hospcode: cfg.hospcode, hospname: '' };
  try {
    const rows = await db.query(cfg.db, 'SELECT hospitalcode, hospitalname FROM opdconfig LIMIT 1');
    data.connected = true;
    if (rows[0]) {
      data.hospname = String(rows[0].hospitalname || '').trim();
      data.hospcode = data.hospcode || String(rows[0].hospitalcode || '').trim();
    }
  } catch (e) {
    // ถ้าไม่มีตาราง opdconfig แต่ยังต่อได้ ให้ถือว่าเชื่อมต่อแล้ว
    try { await db.query(cfg.db, 'SELECT 1 AS x'); data.connected = true; } catch { data.error = e.message; }
  }
  infoCache = { key, at: Date.now(), data };
  res.json(data);
}));

// ---------------- config APIs (หน้าตั้งค่าการเชื่อมต่อ) ----------------
app.get('/api/config', wrap(async (req, res) => {
  const c = config.load();
  res.json({
    ok: true,
    db: { type: c.db.type, host: c.db.host, port: c.db.port, database: c.db.database, user: c.db.user, hasPassword: !!c.db.password },
    hospcode: c.hospcode,
    apiToken: c.apiToken,
  });
}));

app.post('/api/config/test', wrap(async (req, res) => {
  const d = mergeDb(req.body.db);
  if (!d.host || !d.database || !d.user) return res.status(400).json({ ok: false, message: 'กรุณากรอก IP Server, Database และ Username' });
  try {
    const version = await db.test(d);
    let hospcode = '';
    try { hospcode = await readHospcode((s, p) => db.queryTemp(d, s, p)); } catch { /* ไม่มีตาราง opdconfig */ }
    res.json({ ok: true, message: `เชื่อมต่อสำเร็จ (${d.type === 'postgresql' ? 'PostgreSQL' : 'MySQL'} ${version || ''})`, hospcode });
  } catch (e) {
    res.json({ ok: false, message: 'เชื่อมต่อไม่สำเร็จ: ' + e.message });
  }
}));

app.post('/api/config/token', wrap(async (req, res) => {
  const hospcode = String(req.body.hospcode || '').trim();
  if (!/^[0-9A-Za-z]{3,10}$/.test(hospcode)) return res.status(400).json({ ok: false, message: 'กรุณากรอกรหัสสถานพยาบาลให้ถูกต้องก่อนสร้าง Token' });
  res.json({ ok: true, token: config.generateToken(hospcode) });
}));

app.post('/api/config', wrap(async (req, res) => {
  const d = mergeDb(req.body.db);
  const hospcode = String(req.body.hospcode || '').trim();
  const apiToken = String(req.body.apiToken || '').trim();
  if (!d.host || !d.database || !d.user) return res.status(400).json({ ok: false, message: 'กรุณากรอก IP Server, Database และ Username' });
  if (!apiToken) return res.status(400).json({ ok: false, message: 'กรุณาสร้าง Token ก่อนบันทึก' });
  if (hospcode && !apiToken.startsWith(hospcode)) return res.status(400).json({ ok: false, message: 'Token ต้องขึ้นต้นด้วยรหัสสถานพยาบาล' });
  config.save({ ...config.load(), db: d, hospcode, apiToken });
  db.reset();
  Q.resetDetection();
  infoCache = { key: '', at: 0, data: null };
  res.json({ ok: true, message: 'บันทึกข้อมูลการเชื่อมต่อเรียบร้อย' });
}));

// ---------------- auth ----------------
app.post('/api/auth/login', wrap(async (req, res) => {
  const ip = req.ip;
  if (tooManyFails(ip)) return res.status(429).json({ ok: false, message: 'เข้าสู่ระบบผิดหลายครั้ง กรุณารอ 5 นาที' });
  const username = String(req.body.username || '').trim();
  const password = String(req.body.password || '');
  if (!username || !password) return res.status(400).json({ ok: false, message: 'กรุณากรอก Username และ Password' });
  const cfg = config.load();
  if (!config.isDbConfigured(cfg)) return res.status(503).json({ ok: false, message: 'ยังไม่ได้ตั้งค่าการเชื่อมต่อฐานข้อมูล' });

  const rows = await db.query(cfg.db,
    'SELECT officer_login_name, officer_name, officer_login_password_md5 FROM officer WHERE officer_login_name = ? LIMIT 1',
    [username]);
  // MD5 เป็น hash ทางเดียว ถอดกลับไม่ได้ จึงตรวจโดยนำรหัสที่กรอกไป MD5 แล้วเทียบกับค่าในฐานข้อมูล
  const md5 = crypto.createHash('md5').update(password, 'utf8').digest('hex');
  const u = rows[0];
  if (!u || String(u.officer_login_password_md5 || '').trim().toLowerCase() !== md5) {
    addFail(ip);
    return res.status(401).json({ ok: false, message: 'Username หรือ Password ไม่ถูกต้อง' });
  }
  fails.delete(ip);
  if (!cfg.apiToken) return res.status(503).json({ ok: false, message: 'ยังไม่ได้สร้าง Token ในหน้าตั้งค่าการเชื่อมต่อ' });
  const user = { name: u.officer_name || u.officer_login_name, login: u.officer_login_name };
  const sid = newSession({ user, kind: 'db' });
  res.json({ ok: true, session: sid, apiToken: cfg.apiToken, user, kind: 'db' });
}));

app.post('/api/auth/bms', wrap(async (req, res) => {
  const sessionId = String(req.body.sessionId || '').trim();
  if (!sessionId || sessionId.length > 200) return res.status(400).json({ ok: false, message: 'BMS Session ID ไม่ถูกต้อง' });
  let info;
  try { info = await bms.retrieveBmsSession(sessionId); } catch (e) {
    return res.status(401).json({ ok: false, message: e.message });
  }
  const cfg = config.load();
  // ถ้ายังไม่มี token ให้สร้างอัตโนมัติจากรหัสสถานพยาบาลใน opdconfig
  if (!cfg.apiToken) {
    let hospcode = cfg.hospcode;
    if (!hospcode) { try { hospcode = await readHospcode((s, p) => bms.executeSql(info.conn, s, p)); } catch { /* ignore */ } }
    if (!hospcode) return res.status(503).json({ ok: false, message: 'ยังไม่ได้สร้าง Token ในหน้าตั้งค่าการเชื่อมต่อ' });
    cfg.hospcode = hospcode;
    cfg.apiToken = config.generateToken(hospcode);
    config.save(cfg);
  }
  const user = { name: info.userInfo.name || 'BMS User', location: info.userInfo.location || '' };
  const sid = newSession({ user, kind: 'bms', conn: info.conn });
  res.json({ ok: true, session: sid, apiToken: cfg.apiToken, user, kind: 'bms' });
}));

app.get('/api/auth/me', (req, res) => {
  const s = getSession(req);
  if (!s) return res.status(401).json({ ok: false, message: 'กรุณาเข้าสู่ระบบ' });
  res.json({ ok: true, user: s.user, kind: s.kind });
});

app.post('/api/auth/logout', (req, res) => {
  const m = (req.headers.authorization || '').match(/^Bearer\s+(\S+)$/i);
  if (m) sessions.delete(m[1]);
  res.json({ ok: true });
});

// ---------------- data API (เส้นทางเข้ารหัส + ต้องมี token) ----------------
// รูปแบบ: GET /api/x/<base64url( IV16 + AES-256-CBC({a, p, t}) )>
// key = SHA-256(token)  และต้องส่ง header  X-API-Token: <token>
function decryptPayload(payload, token) {
  const buf = Buffer.from(payload.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  if (buf.length < 32) throw new Error('bad payload');
  const key = crypto.createHash('sha256').update(token, 'utf8').digest();
  const dec = crypto.createDecipheriv('aes-256-cbc', key, buf.subarray(0, 16));
  const out = Buffer.concat([dec.update(buf.subarray(16)), dec.final()]).toString('utf8');
  return JSON.parse(out);
}

const ACTIONS = {
  deps: Q.departments, visits: Q.visits, dashboard: Q.dashboard, er: Q.erVisits,
  alldeps: Q.allDepartments, // รายชื่อห้องทั้งหมด + ห้องที่ไม่นับเวลา
  excluded_set: Q.setExcluded, // บันทึกห้องที่ไม่นับเวลา (ต้องเข้าสู่ระบบ)
  // IPD ปี 70
  ipd_kpi: IPD.kpi, ipd_wards: IPD.wardList, ipd_manual_get: IPD.manualGet,
  ipd_manual_save: IPD.manualSave, ipd_targets_save: IPD.targetsSave, // ต้องเข้าสู่ระบบ
  // NCD ปี 70
  ncd_kpi: NCD.kpi, ncd_settings_get: NCD.settingsGet,
  ncd_settings_save: NCD.settingsSave, // ต้องเข้าสู่ระบบ
};
const LOGIN_ONLY = new Set(['excluded_set', 'ipd_manual_save', 'ipd_targets_save', 'ncd_settings_save']);

app.get('/api/x/:payload', wrap(async (req, res) => {
  const cfg = config.load();
  const token = String(req.headers['x-api-token'] || '').trim();
  if (!token) return res.status(401).json({ ok: false, message: 'ต้องระบุ Token (header: X-API-Token)' });
  const a = Buffer.from(token), b = Buffer.from(cfg.apiToken || '');
  if (!cfg.apiToken || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(403).json({ ok: false, message: 'Token ไม่ถูกต้อง' });
  }
  let req0;
  try { req0 = decryptPayload(req.params.payload, token); } catch {
    return res.status(400).json({ ok: false, message: 'คำขอไม่ถูกต้อง' });
  }
  const fn = ACTIONS[req0 && req0.a];
  if (!fn) return res.status(404).json({ ok: false, message: 'ไม่พบ API' });
  const run = runnerFor(getSession(req));
  if (LOGIN_ONLY.has(req0.a) && !getSession(req)) return res.status(401).json({ ok: false, message: 'กรุณาเข้าสู่ระบบ' });
  const data = await fn(run, req0.p || {});
  res.set('Cache-Control', 'no-store');
  res.json({ ok: true, data });
}));

app.use('/api', (req, res) => res.status(404).json({ ok: false, message: 'ไม่พบ API' }));

// ---------------- pages ----------------
const PUB = path.join(__dirname, 'public');
app.get('/vendor/crypto-js.js', (req, res) => res.sendFile(require.resolve('crypto-js/crypto-js.js')));
app.get('/', (req, res) => res.sendFile(path.join(PUB, 'login.html')));
app.get('/settings', (req, res) => res.sendFile(path.join(PUB, 'settings.html')));
app.get('/index', (req, res) => res.sendFile(path.join(PUB, 'index.html')));
app.get('/ipd', (req, res) => res.sendFile(path.join(PUB, 'ipd.html')));
app.get('/ncd', (req, res) => res.sendFile(path.join(PUB, 'ncd.html')));
app.use(express.static(PUB, { index: false }));

app.listen(PORT, () => console.log(`Service OPD running at http://localhost:${PORT}`));
