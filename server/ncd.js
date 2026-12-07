// ตัวชี้วัดกลุ่มโรคไม่ติดต่อเรื้อรัง (NCDs) ปีงบประมาณ — ดึงจาก HOSxP + ข้อมูลบางส่วนที่บันทึกเอง
//   กลุ่ม 1 คัดกรองและค้นหาผู้ป่วยรายใหม่ : ovst, patient, ovstdiag, opdscreen, lab_head/lab_order, clinicmember
//   กลุ่ม 2 การควบคุมโรคและโรคสงบ       : clinicmember, lab (HbA1c/FBS), opdscreen (BP), opitemrece+drugitems (ยาเบาหวาน)
//   กลุ่ม 3 ภาวะแทรกซ้อนและไต            : cm_dm_cmbty_screen, ovstdiag (Z13.5/H36.0), opdscreen_cvd, lab (eGFR/urine albumin), ipt+iptdiag
// ตัวตนผู้ป่วย = เลขบัตรประชาชน (CID) ถ้ามี 13 หลัก ไม่งั้นใช้ HN · ตัดผู้ที่เสียชีวิต / ออกจากพื้นที่ / จำหน่ายจากทะเบียน ก่อนวันเริ่มปีงบ
const fs = require('fs');
const path = require('path');
const config = require('./config');

const SETTINGS_FILE = path.join(config.DATA_DIR, 'ncd-settings.json');
const DAY = 86400000;
const CACHE_MS = 10 * 60 * 1000;
const cache = new Map();

// ---------- วันที่ ----------
const dnum = (s) => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return Date.UTC(y, m - 1, d) / DAY; };
const dstr = (n) => new Date(n * DAY).toISOString().slice(0, 10);
const ds = (v) => (v === null || v === undefined ? null : v instanceof Date ? dstr(Math.floor(v.getTime() / DAY - v.getTimezoneOffset() / 1440)) : String(v).slice(0, 10));
function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function fiscal(fyBE) {
  const fy = Number(fyBE);
  if (!Number.isInteger(fy) || fy < 2550 || fy > 2650) throw Object.assign(new Error('ปีงบประมาณไม่ถูกต้อง'), { status: 400 });
  const y = fy - 543;
  return { fy, start: `${y - 1}-10-01`, end: `${y}-09-30` };
}
const ageAt = (birth, at) => {
  if (!birth) return null;
  const b = ds(birth), [by, bm, bd] = b.split('-').map(Number), [ay, am, ad] = at.split('-').map(Number);
  return ay - by - (am < bm || (am === bm && ad < bd) ? 1 : 0);
};
const numv = (v) => {
  if (v === null || v === undefined) return null;
  const m = String(v).replace(',', '.').match(/-?\d+(\.\d+)?/);
  if (!m) return null;
  const n = Number(m[0]);
  return Number.isFinite(n) ? n : null;
};
const pct = (n, d) => (d > 0 ? (n / d) * 100 : null);

// ---------- ค่าตั้งต้น ----------
// ค่าเป้าหมายอ้างอิงที่ใช้กันทั่วไปในระบบ HDC / แผนงาน NCD (ปรับได้ในหน้าตั้งค่า) · dir: gt = สูงกว่าดี, lt = ต่ำกว่าดี
const DEFAULT_TARGETS = {
  dmScreen: { dir: 'gt', value: 90, unit: '%' },
  htScreen: { dir: 'gt', value: 90, unit: '%' },
  dmFollow: { dir: 'gt', value: 90, unit: '%' },
  htFollow: { dir: 'gt', value: 90, unit: '%' },
  dmIncidence: { dir: 'lt', value: null, unit: '%' },
  htIncidence: { dir: 'lt', value: null, unit: '%' },
  dmControl: { dir: 'gt', value: 40, unit: '%' },
  htControl: { dir: 'gt', value: 60, unit: '%' },
  remission: { dir: 'gt', value: null, unit: '%' },
  a1cCoverage: { dir: 'gt', value: null, unit: '%' },
  cvRisk: { dir: 'gt', value: 90, unit: '%' },
  eye: { dir: 'gt', value: 60, unit: '%' },
  foot: { dir: 'gt', value: 60, unit: '%' },
  ckdScreen: { dir: 'gt', value: 80, unit: '%' },
  ckdSlow: { dir: 'gt', value: 66, unit: '%' },
  acscDm: { dir: 'lt', value: null, unit: 'ต่อ 100' },
  acscHt: { dir: 'lt', value: null, unit: 'ต่อ 100' },
};
// ข้อมูลรายปีที่ HOSxP ไม่มี (กรอกเอง) — ว่าง = ใช้ค่าจาก HOSxP
const MANUAL_FIELDS = ['remission_den', 'cv_assessed', 'cv_lt10', 'cv_10_19', 'cv_ge20', 'foot_done', 'eye_done'];

function loadSettings() {
  try {
    const raw = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
    return { clinics: raw.clinics || {}, targets: raw.targets || {}, manual: raw.manual || {} };
  } catch { return { clinics: {}, targets: {}, manual: {} }; }
}
function saveSettings(s) {
  fs.mkdirSync(path.dirname(SETTINGS_FILE), { recursive: true });
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(s, null, 2), 'utf8');
}
function targetsOf(S) {
  const t = {};
  for (const [k, v] of Object.entries(DEFAULT_TARGETS)) t[k] = { ...v, ...(S.targets[k] || {}) };
  return t;
}

// ---------- คลินิก (หาอัตโนมัติจากชื่อ · แก้ได้) ----------
async function clinicList(run) {
  const rows = await run('SELECT clinic, name FROM clinic ORDER BY clinic');
  return rows.map((r) => ({ clinic: String(r.clinic).trim(), name: r.name || r.clinic }));
}
async function clinicsOf(run, S) {
  const list = await clinicList(run);
  const find = (re) => (list.find((c) => re.test(c.name)) || {}).clinic || null;
  const auto = { dm: find(/เบาหวาน/), ht: find(/ความดัน/), ckd: find(/(^|\s)\d*\s*(อายุรกรรม)?ไต(?!เทียม)/) || find(/ไต(?!เทียม)/) };
  const c = { ...auto };
  for (const k of ['dm', 'ht', 'ckd']) if (S.clinics[k]) c[k] = S.clinics[k];
  const name = (code) => (list.find((x) => x.clinic === code) || {}).name || null;
  return { dm: c.dm, ht: c.ht, ckd: c.ckd, names: { dm: name(c.dm), ht: name(c.ht), ckd: name(c.ckd) }, auto };
}

// ---------- รหัสรายการ lab (หาจากชื่อ) ----------
const LAB_RULES = {
  a1c: { re: /a1c/i },
  fbs: { re: /(^|[^a-z])fbs|fasting/i, not: /(100|75|50)\s*g/i },
  egfr: { re: /egfr|gfr\b/i, not: /stage|creat|cret/i },
  ualb: { re: /micro\s*alb|uacr|albumin\s*\/?\s*creat|urine\s*protein\s*\(albumin\)|^protein\s*\(albumin\)/i, not: /serum|fluid/i },
};
async function labCodes(run) {
  const rows = await run('SELECT lab_items_code, lab_items_name FROM lab_items');
  const out = {};
  for (const [k, r] of Object.entries(LAB_RULES)) {
    out[k] = rows.filter((x) => {
      const n = String(x.lab_items_name || '').replace(/^\(ปิด\)\s*/, '').trim();
      return r.re.test(n) && !(r.not && r.not.test(n));
    }).map((x) => ({ code: Number(x.lab_items_code), name: String(x.lab_items_name || '').trim() }));
  }
  return out;
}
async function labValues(run, codes, from, to) {
  if (!codes.length) return [];
  const ids = codes.map((c) => c.code).filter(Number.isInteger);
  if (!ids.length) return [];
  const rows = await run(
    `SELECT lh.hn, lh.order_date d, lo.lab_order_result r FROM lab_order lo
       JOIN lab_head lh ON lh.lab_order_number = lo.lab_order_number
      WHERE lo.lab_items_code IN (${ids.join(',')}) AND lh.order_date BETWEEN ? AND ?`, [from, to]);
  const out = [];
  for (const x of rows) {
    const v = numv(x.r);
    if (v !== null && x.hn) out.push({ hn: String(x.hn), d: ds(x.d), v });
  }
  return out;
}

const DM_DRUG = /(metformin|glipizide|glibenclamide|gliclazide|glimepiride|pioglitazone|insulin|mixtard|actrapid|lantus|levemir|novomix|novorapid|humulin|sitagliptin|vildagliptin|linagliptin|saxagliptin|alogliptin|empagliflozin|dapagliflozin|canagliflozin|acarbose|liraglutide|semaglutide|dulaglutide)/i;

// ---------- คำนวณ ----------
async function kpi(run, { fy, refresh }) {
  const F = fiscal(fy);
  const key = `${F.fy}`;
  const hit = cache.get(key);
  if (hit && !refresh && Date.now() - hit.t < CACHE_MS) return hit.data;
  const data = await compute(run, F);
  cache.set(key, { t: Date.now(), data });
  return data;
}

async function compute(run, F) {
  const S = loadSettings();
  const targets = targetsOf(S);
  const today = todayStr();
  if (today < F.start) {
    return { fy: F.fy, start: F.start, end: F.end, lastDay: null, notStarted: true, targets, clinics: await clinicsOf(run, S), manual: S.manual[F.fy] || {} };
  }
  const last = today < F.end ? today : F.end;
  const P = fiscal(F.fy - 1);
  const s0 = dnum(F.start), sLast = dnum(last);
  const lookback = `${F.fy - 543 - 6}-10-01`; // ประวัติวินิจฉัยย้อนหลัง 5 ปี
  const C = await clinicsOf(run, S);
  const codes = await labCodes(run);

  // ตัวตน: CID 13 หลัก ถ้าไม่มีใช้ HN
  const idOf = new Map(); // hn -> key
  const info = new Map(); // key -> {hn, birthday, sex, deadBefore}
  const remember = (r) => {
    const hn = String(r.hn);
    const cid = String(r.cid || '').trim();
    const k = /^\d{13}$/.test(cid) && !/^0+$/.test(cid) ? cid : 'HN' + hn;
    idOf.set(hn, k);
    if (!info.has(k)) {
      const dd = ds(r.deathday);
      const dead = String(r.death || '').trim() === 'Y';
      info.set(k, { hn, birthday: ds(r.birthday), sex: String(r.sex || '').trim(), deadBefore: dead && (!dd || dd < F.start), name: r.ptname || '' });
    }
    return k;
  };
  const K = (hn) => idOf.get(String(hn));

  // 1) ผู้มารับบริการในปีงบ (OPD)
  const vis = await run(
    `SELECT o.hn, MIN(o.vstdate) fv, p.cid, p.birthday, p.sex, p.death, p.deathday,
            CONCAT(p.pname, p.fname, ' ', p.lname) ptname
       FROM ovst o JOIN patient p ON p.hn = o.hn
      WHERE o.vstdate BETWEEN ? AND ?
      GROUP BY o.hn, p.cid, p.birthday, p.sex, p.death, p.deathday, p.pname, p.fname, p.lname`, [F.start, last]);
  const visited = new Set();
  for (const r of vis) visited.add(remember(r));

  // 2) ทะเบียนคลินิก DM / HT / CKD
  const clin = [C.dm, C.ht, C.ckd].filter(Boolean);
  const reg = { dm: new Map(), ht: new Map(), ckd: new Map() }; // key -> regdate
  const regAny = { dm: new Set(), ht: new Set() }; // อยู่ในทะเบียน (ทุกสถานะ) — ใช้ตัดออกจากกลุ่มคัดกรอง
  let regExcluded = 0;
  if (clin.length) {
    const ph = clin.map(() => '?').join(',');
    const rows = await run(
      `SELECT m.hn, m.clinic, m.regdate, m.discharge, m.dchdate, m.clinic_member_status_id st,
              p.cid, p.birthday, p.sex, p.death, p.deathday, CONCAT(p.pname, p.fname, ' ', p.lname) ptname
         FROM clinicmember m JOIN patient p ON p.hn = m.hn
        WHERE m.clinic IN (${ph})`, clin);
    for (const r of rows) {
      const k = idOf.get(String(r.hn)) || remember(r);
      const cl = String(r.clinic).trim();
      const g = cl === C.dm ? 'dm' : cl === C.ht ? 'ht' : 'ckd';
      if (g !== 'ckd') regAny[g].add(k);
      const st = Number(r.st);
      const dch = String(r.discharge || '').trim() === 'Y' && (!r.dchdate || ds(r.dchdate) < F.start);
      if (st === 2 || st === 10 || dch || info.get(k).deadBefore) { regExcluded++; continue; }
      const rd = ds(r.regdate);
      if (rd && rd > last) continue;
      const prev = reg[g].get(k);
      if (!prev || (rd && rd < prev)) reg[g].set(k, rd || F.start);
    }
  }
  // ผู้ป่วยที่ใช้คิด = อยู่ในทะเบียน + มารับบริการในปีงบอย่างน้อย 1 ครั้ง
  const active = { dm: new Set(), ht: new Set(), ckd: new Set() };
  for (const g of ['dm', 'ht', 'ckd']) for (const k of reg[g].keys()) if (visited.has(k)) active[g].add(k);
  const dmht = new Set([...active.dm, ...active.ht]);

  // 3) ประวัติวินิจฉัย DM (E10–E14) / HT (I10–I15)
  const dx = await run(
    `SELECT hn, CASE WHEN icd10 LIKE 'E1%' THEN 'dm' ELSE 'ht' END g,
            MIN(CASE WHEN vstdate < ? THEN vstdate END) before_fy,
            MIN(CASE WHEN vstdate >= ? THEN vstdate END) in_fy
       FROM ovstdiag
      WHERE vstdate BETWEEN ? AND ? AND (icd10 BETWEEN 'E10' AND 'E14ZZ' OR icd10 BETWEEN 'I10' AND 'I15ZZ')
      GROUP BY hn, CASE WHEN icd10 LIKE 'E1%' THEN 'dm' ELSE 'ht' END`, [F.start, F.start, lookback, last]);
  const dxBefore = { dm: new Set(), ht: new Set() }, dxFirstFy = { dm: new Map(), ht: new Map() };
  for (const r of dx) {
    const k = K(r.hn);
    if (!k) continue;
    if (r.before_fy) dxBefore[r.g].add(k);
    if (r.in_fy) {
      const d = ds(r.in_fy), p = dxFirstFy[r.g].get(k);
      if (!p || d < p) dxFirstFy[r.g].set(k, d);
    }
  }
  // วันวินิจฉัยครั้งแรกในปีงบ ของคนที่ไม่เคยวินิจฉัยก่อนปีงบ = ผู้ป่วยรายใหม่
  const newDx = (g, k) => (!dxBefore[g].has(k) ? dxFirstFy[g].get(k) || null : null);

  // 4) ค่าคัดกรองจากหน้าซักประวัติ (opdscreen) ปีงบนี้ + ปีก่อน
  const scr = await run(
    `SELECT hn, vstdate d, bps, bpd, fbs FROM opdscreen
      WHERE vstdate BETWEEN ? AND ? AND (bps > 0 OR fbs > 0)`, [P.start, last]);
  const bp = new Map(), fbsScr = []; // key -> [{d,s,dia}]
  for (const r of scr) {
    const k = K(r.hn) || null;
    const d = ds(r.d);
    const s = Number(r.bps), dia = Number(r.bpd), f = Number(r.fbs);
    if (s > 40 && s < 300 && dia > 20 && dia < 200) {
      if (k || d < F.start) {
        const kk = k || 'HN' + r.hn;
        if (!bp.has(kk)) bp.set(kk, []);
        bp.get(kk).push({ d, s, dia });
      }
    }
    if (f > 20 && f < 1000) fbsScr.push({ hn: String(r.hn), d, v: f });
  }

  // 5) ผล lab
  const [a1c, fbsLab, egfr, ualb] = await Promise.all([
    labValues(run, codes.a1c, F.start, last),
    labValues(run, codes.fbs, P.start, last),
    labValues(run, codes.egfr, P.start, last),
    labValues(run, codes.ualb, F.start, last),
  ]);
  const group = (arr, inFy) => {
    const m = new Map();
    for (const x of arr) {
      if (inFy && x.d < F.start) continue;
      const k = K(x.hn) || 'HN' + x.hn;
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(x);
    }
    for (const v of m.values()) v.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
    return m;
  };
  const A1C = group(a1c.filter((x) => x.v > 2 && x.v < 25), true);
  const FBSall = group([...fbsLab, ...fbsScr].filter((x) => x.v > 20 && x.v < 1000), false);
  const EGFR = group(egfr.filter((x) => x.v > 0 && x.v < 250), false);
  const UALB = group(ualb, true);
  const inFy = (arr) => (arr || []).filter((x) => x.d >= F.start);
  const prevFy = (arr) => (arr || []).filter((x) => x.d >= P.start && x.d <= P.end);
  for (const v of bp.values()) v.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));

  // ===================== กลุ่ม 1 คัดกรอง =====================
  // ประชากรเป้าหมาย: อายุ ≥ 35 ปี (ณ วันเริ่มปีงบ) ที่มารับบริการในปีงบ ยังไม่เสียชีวิตก่อนปีงบ
  const pop35 = [];
  for (const k of visited) {
    const p = info.get(k);
    if (!p || p.deadBefore) continue;
    const a = ageAt(p.birthday, F.start);
    if (a !== null && a >= 35) pop35.push(k);
  }
  const knownDM = (k) => regAny.dm.has(k) || dxBefore.dm.has(k);
  const knownHT = (k) => regAny.ht.has(k) || dxBefore.ht.has(k);

  // 1.1 คัดกรองเบาหวาน
  const dmPop = pop35.filter((k) => !knownDM(k));
  const dmS = { den: dmPop.length, num: 0, normal: 0, risk: 0, suspect: 0 };
  const dmSuspects = [];
  for (const k of dmPop) {
    const v = inFy(FBSall.get(k));
    if (!v.length) continue;
    dmS.num++;
    const hi = v.find((x) => x.v >= 126);
    const mx = Math.max(...v.map((x) => x.v));
    if (hi) { dmS.suspect++; dmSuspects.push({ k, d: hi.d, v: hi.v, after: v.filter((x) => x.d > hi.d) }); }
    else if (mx >= 100) dmS.risk++;
    else dmS.normal++;
  }
  // 1.2 คัดกรองความดันโลหิตสูง
  const htPop = pop35.filter((k) => !knownHT(k));
  const htS = { den: htPop.length, num: 0, normal: 0, risk: 0, suspect: 0 };
  const htSuspects = [];
  for (const k of htPop) {
    const v = inFy(bp.get(k));
    if (!v.length) continue;
    htS.num++;
    const hi = v.find((x) => x.s >= 140 || x.dia >= 90);
    if (hi) { htS.suspect++; htSuspects.push({ k, d: hi.d, s: hi.s, dia: hi.dia, after: v.filter((x) => x.d > hi.d) }); }
    else if (v.some((x) => x.s >= 120 || x.dia >= 80)) htS.risk++;
    else htS.normal++;
  }
  // 1.3 สงสัยป่วย → ติดตามยืนยัน (วินิจฉัยแล้ว / ตรวจซ้ำแล้วยังไม่วินิจฉัย / ยังไม่ได้ติดตาม)
  const follow = (list, g) => {
    const out = { den: list.length, dx: 0, retest: 0, none: 0, rows: [] };
    for (const x of list) {
      const dxd = dxFirstFy[g].get(x.k);
      const regd = reg[g].get(x.k);
      let st;
      if ((dxd && dxd >= x.d) || (regd && regd >= x.d)) { st = 'dx'; out.dx++; }
      else if (x.after.length) { st = 'retest'; out.retest++; }
      else { st = 'none'; out.none++; }
      const p = info.get(x.k) || {};
      out.rows.push({ hn: p.hn, name: p.name, d: x.d, value: g === 'dm' ? x.v : `${x.s}/${x.dia}`, status: st,
        dxDate: dxd && dxd >= x.d ? dxd : regd && regd >= x.d ? regd : null, retests: x.after.length });
    }
    out.num = out.dx + out.retest;
    out.rows.sort((a, b) => ({ none: 0, retest: 1, dx: 2 }[a.status] - { none: 0, retest: 1, dx: 2 }[b.status]) || (a.d < b.d ? -1 : 1));
    out.rows = out.rows.slice(0, 1000);
    return out;
  };
  const dmFollow = follow(dmSuspects, 'dm');
  const htFollow = follow(htSuspects, 'ht');

  // 1.4 อุบัติการณ์ผู้ป่วยรายใหม่จากกลุ่มเสี่ยงปีที่แล้ว
  const dmRisk = new Set(), htRisk = new Set();
  for (const [k, v] of FBSall) {
    const pv = prevFy(v);
    const rd = reg.dm.get(k);
    if (!pv.length || dxBefore.dm.has(k) || (rd && rd < F.start)) continue;
    const mx = Math.max(...pv.map((x) => x.v));
    if (mx >= 100 && mx < 126) dmRisk.add(k);
  }
  for (const [k, v] of bp) {
    const pv = prevFy(v);
    if (!pv.length || dxBefore.ht.has(k)) continue;
    if (pv.some((x) => x.s >= 140 || x.dia >= 90)) continue;
    if (pv.some((x) => x.s >= 120 || x.dia >= 80)) htRisk.add(k);
  }
  const dmInc = { den: dmRisk.size, num: [...dmRisk].filter((k) => newDx('dm', k)).length };
  const htInc = { den: htRisk.size, num: [...htRisk].filter((k) => newDx('ht', k)).length };

  // ===================== กลุ่ม 2 ควบคุมโรค =====================
  // 2.1 DM ควบคุมได้: HbA1c ครั้งล่าสุดในปีงบ < 7%
  const dmC = { den: 0, num: 0, a1cBands: { lt7: 0, b7_8: 0, b8_9: 0, ge9: 0 }, fbsOnly: { den: 0, num: 0 } };
  for (const k of active.dm) {
    const v = A1C.get(k);
    if (v && v.length) {
      dmC.den++;
      const x = v[v.length - 1].v;
      if (x < 7) { dmC.num++; dmC.a1cBands.lt7++; } else if (x < 8) dmC.a1cBands.b7_8++; else if (x < 9) dmC.a1cBands.b8_9++; else dmC.a1cBands.ge9++;
    } else {
      // ไม่มี HbA1c → ใช้ FPG 2 ครั้งล่าสุดติดกันอยู่ในช่วง 80–130 (แสดงแยก ไม่รวมในตัวหลัก)
      const f = inFy(FBSall.get(k));
      if (f.length >= 2) {
        dmC.fbsOnly.den++;
        const a = f[f.length - 1].v, b = f[f.length - 2].v;
        if (a >= 80 && a <= 130 && b >= 80 && b <= 130) dmC.fbsOnly.num++;
      }
    }
  }
  // 2.2 HT ควบคุมได้: BP ครั้งล่าสุดในปีงบ < 140/90
  const htC = { den: 0, num: 0 };
  for (const k of active.ht) {
    const v = inFy(bp.get(k));
    if (!v.length) continue;
    htC.den++;
    const x = v[v.length - 1];
    if (x.s < 140 && x.dia < 90) htC.num++;
  }
  // 2.3 เบาหวานระยะสงบ: ไม่ได้รับยาเบาหวานใน 6 เดือนล่าสุด (180 วัน) และ HbA1c ล่าสุด < 6.5%
  const since = dstr(sLast - 180);
  let drugRows = null;
  try {
    const items = (await run('SELECT icode, name FROM drugitems')).filter((x) => DM_DRUG.test(String(x.name || ''))).map((x) => String(x.icode));
    drugRows = items.length ? await run(
      `SELECT DISTINCT hn FROM opitemrece WHERE vstdate BETWEEN ? AND ? AND icode IN (${items.map(() => '?').join(',')})`, [since, last, ...items]) : [];
  } catch { drugRows = null; }
  const onDrug = new Set((drugRows || []).map((r) => K(r.hn)).filter(Boolean));
  const remission = { num: 0, candidates: 0, drugCheck: !!drugRows };
  for (const k of active.dm) {
    const v = A1C.get(k);
    if (!v || !v.length) continue;
    remission.candidates++;
    if (v[v.length - 1].v < 6.5 && drugRows && !onDrug.has(k)) remission.num++;
  }
  // 2.4 ความครอบคลุมการตรวจ HbA1c
  const a1cCov = { den: active.dm.size, num: [...active.dm].filter((k) => (A1C.get(k) || []).length).length };

  // ===================== กลุ่ม 3 ภาวะแทรกซ้อนและไต =====================
  // 3.1 Thai CV risk (บันทึกใน opdscreen_cvd) อายุ 35–70 ปี ผู้ป่วย DM/HT
  const cvPop = [...dmht].filter((k) => { const a = ageAt((info.get(k) || {}).birthday, F.start); return a !== null && a >= 35 && a <= 70; });
  const cvRows = await run(
    `SELECT v.hn, c.risk_score FROM opdscreen_cvd c JOIN ovst v ON v.vn = c.vn
      WHERE v.vstdate BETWEEN ? AND ?`, [F.start, last]).catch(() => []);
  const cvLast = new Map();
  for (const r of cvRows) { const k = K(r.hn); if (k) cvLast.set(k, numv(r.risk_score)); }
  const cv = { den: cvPop.length, num: 0, lt10: 0, b10_19: 0, ge20: 0, source: 'hosxp' };
  for (const k of cvPop) {
    if (!cvLast.has(k)) continue;
    cv.num++;
    const r = cvLast.get(k);
    if (r === null) continue;
    if (r < 10) cv.lt10++; else if (r < 20) cv.b10_19++; else cv.ge20++;
  }
  const man = S.manual[F.fy] || {};
  if (man.cv_assessed !== undefined && man.cv_assessed !== null) {
    Object.assign(cv, { num: man.cv_assessed, lt10: man.cv_lt10 || 0, b10_19: man.cv_10_19 || 0, ge20: man.cv_ge20 || 0, source: 'manual', hosxpNum: cv.num });
  }

  // 3.2 / 3.3 คัดกรองตา และเท้า ในผู้ป่วยเบาหวาน
  const eyeSet = new Set(), footSet = new Set();
  const cm = await run(
    `SELECT hn, do_eye_screen e, do_foot_screen f FROM cm_dm_cmbty_screen WHERE screen_date BETWEEN ? AND ?`, [F.start, last]).catch(() => []);
  for (const r of cm) {
    const k = K(r.hn);
    if (!k) continue;
    if (String(r.e || '').trim() === 'Y') eyeSet.add(k);
    if (String(r.f || '').trim() === 'Y') footSet.add(k);
  }
  const eyeDx = await run(
    `SELECT DISTINCT hn FROM ovstdiag WHERE vstdate BETWEEN ? AND ? AND (icd10 LIKE 'Z135%' OR icd10 LIKE 'H360%')`, [F.start, last]);
  for (const r of eyeDx) { const k = K(r.hn); if (k) eyeSet.add(k); }
  const eye = { den: active.dm.size, num: [...active.dm].filter((k) => eyeSet.has(k)).length, source: 'hosxp' };
  const foot = { den: active.dm.size, num: [...active.dm].filter((k) => footSet.has(k)).length, source: 'hosxp' };
  if (man.eye_done !== undefined && man.eye_done !== null) Object.assign(eye, { hosxpNum: eye.num, num: man.eye_done, source: 'manual' });
  if (man.foot_done !== undefined && man.foot_done !== null) Object.assign(foot, { hosxpNum: foot.num, num: man.foot_done, source: 'manual' });

  // 3.4 คัดกรอง CKD (eGFR + urine albumin) ในผู้ป่วย DM/HT
  const ckdS = { den: dmht.size, num: 0, egfrOnly: 0, ualbOnly: 0 };
  for (const k of dmht) {
    const e = inFy(EGFR.get(k)).length > 0, u = (UALB.get(k) || []).length > 0;
    if (e && u) ckdS.num++; else if (e) ckdS.egfrOnly++; else if (u) ckdS.ualbOnly++;
  }
  // 3.5 ชะลอไตเสื่อม: CKD ระยะ 3–4 (eGFR แรก 15–59) มี eGFR ≥ 2 ครั้งห่างกัน ≥ 180 วัน · ลดลง < 4 ต่อปี
  const ckdPop = new Set([...dmht, ...active.ckd]);
  const slow = { den: 0, num: 0, stage3a: 0, stage3b: 0, stage4: 0, insufficient: 0 };
  for (const k of ckdPop) {
    const v = EGFR.get(k);
    if (!v || !v.length) continue;
    const lastV = v[v.length - 1];
    if (lastV.d < F.start) continue;
    const base = v[0];
    if (base.v < 15 || base.v >= 60) continue;
    const days = dnum(lastV.d) - dnum(base.d);
    if (days < 180) { slow.insufficient++; continue; }
    slow.den++;
    if (base.v >= 45) slow.stage3a++; else if (base.v >= 30) slow.stage3b++; else slow.stage4++;
    const perYear = ((base.v - lastV.v) / days) * 365.25;
    if (perYear < 4) slow.num++;
  }

  // 3.6 ACSC: นอนโรงพยาบาลด้วยภาวะที่ป้องกันได้ (Dx หลัก)
  const acRows = await run(
    `SELECT i.an, i.hn, TRIM(d.icd10) c FROM ipt i JOIN iptdiag d ON d.an = i.an
      WHERE i.regdate BETWEEN ? AND ? AND TRIM(d.diagtype) = '1'
        AND (d.icd10 LIKE 'E16%' OR d.icd10 BETWEEN 'E100' AND 'E141ZZ' OR d.icd10 LIKE 'I16%' OR d.icd10 LIKE 'I674%')`, [F.start, last]);
  const ac = { hypo: 0, dka: 0, crisis: 0 };
  for (const r of acRows) {
    const c = String(r.c || '');
    if (/^E16[0-2]/.test(c)) ac.hypo++;
    else if (/^E1[0-4][01]/.test(c)) ac.dka++;
    else if (/^(I16|I674)/.test(c)) ac.crisis++;
  }

  const result = (o) => ({ ...o, value: o.value !== undefined ? o.value : pct(o.num, o.den) });
  return {
    fy: F.fy, start: F.start, end: F.end, lastDay: last,
    clinics: C, labs: Object.fromEntries(Object.entries(codes).map(([k, v]) => [k, v.map((x) => x.name)])), targets, manual: man,
    counts: {
      visited: visited.size, pop35: pop35.length,
      regDm: reg.dm.size, regHt: reg.ht.size, regCkd: reg.ckd.size, regExcluded,
      activeDm: active.dm.size, activeHt: active.ht.size, activeCkd: active.ckd.size, activeDmHt: dmht.size,
    },
    screening: {
      dmScreen: result(dmS), htScreen: result(htS),
      dmFollow: result(dmFollow), htFollow: result(htFollow),
      dmIncidence: result(dmInc), htIncidence: result(htInc),
    },
    control: {
      dmControl: result({ ...dmC, fbsOnly: result(dmC.fbsOnly) }), htControl: result(htC),
      remission: { ...remission, den: Number(man.remission_den) || null, value: Number(man.remission_den) > 0 ? pct(remission.num, Number(man.remission_den)) : null },
      a1cCoverage: result(a1cCov),
    },
    complication: {
      cvRisk: result(cv), eye: result(eye), foot: result(foot), ckdScreen: result(ckdS), ckdSlow: result(slow),
      acscDm: { num: ac.hypo + ac.dka, den: active.dm.size, hypo: ac.hypo, dka: ac.dka, value: active.dm.size ? ((ac.hypo + ac.dka) / active.dm.size) * 100 : null },
      acscHt: { num: ac.crisis, den: active.ht.size, crisis: ac.crisis, value: active.ht.size ? (ac.crisis / active.ht.size) * 100 : null },
    },
  };
}

// ---------- ตั้งค่า / บันทึกเอง ----------
const bad = (m) => Object.assign(new Error(m), { status: 400 });
async function settingsGet(run, { fy }) {
  const F = fiscal(fy || 2570);
  const S = loadSettings();
  return { clinics: await clinicsOf(run, S), clinicList: await clinicList(run), targets: targetsOf(S), manual: S.manual[F.fy] || {}, fields: MANUAL_FIELDS };
}
async function settingsSave(run, { fy, clinics, targets, manual }) {
  const S = loadSettings();
  const n = (v) => (v === '' || v === null || v === undefined ? null : Number(v));
  if (clinics && typeof clinics === 'object') {
    for (const k of ['dm', 'ht', 'ckd']) {
      const v = clinics[k];
      if (v === undefined) continue;
      if (v !== '' && v !== null && !/^[A-Za-z0-9_-]{1,10}$/.test(String(v))) throw bad('รหัสคลินิกไม่ถูกต้อง');
      S.clinics[k] = v || null;
    }
  }
  if (targets && typeof targets === 'object') {
    for (const k of Object.keys(DEFAULT_TARGETS)) {
      if (!targets[k]) continue;
      const v = n(targets[k].value);
      if (v !== null && !Number.isFinite(v)) throw bad('ค่าเป้าหมายไม่ถูกต้อง');
      S.targets[k] = { value: v };
    }
  }
  if (manual && typeof manual === 'object') {
    const F = fiscal(fy);
    const o = {};
    for (const f of MANUAL_FIELDS) {
      const v = n(manual[f]);
      if (v !== null && (!Number.isFinite(v) || v < 0)) throw bad('ข้อมูลต้องเป็นตัวเลขไม่ติดลบ');
      if (v !== null) o[f] = v;
    }
    S.manual[F.fy] = o;
  }
  saveSettings(S);
  cache.clear();
  return { ok: true };
}

module.exports = { kpi, settingsGet, settingsSave };
