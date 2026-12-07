// ตัวชี้วัดงานผู้ป่วยใน (IPD) ปีงบประมาณ — ดึงจาก HOSxP + ข้อมูลที่หอผู้ป่วยบันทึกเองรายเดือน
//   กลุ่ม 1 ตัวชี้วัดกระทรวง (MOPH)       : ipt, iptdiag, patient, ipt_newborn / ipt_labour_infant
//   กลุ่ม 2 คุณภาพ/ความปลอดภัย (THIP/HA) : ข้อมูลบันทึกรายเดือนต่อหอผู้ป่วย (data/ipd-manual.json) + วันนอนจาก HOSxP
//   กลุ่ม 3 บริหารเตียง/ทรัพยากร         : ipt, iptdiag, ward + ชั่วโมงการพยาบาลที่บันทึกเอง
const fs = require('fs');
const path = require('path');
const config = require('./config');

const MANUAL_FILE = path.join(config.DATA_DIR, 'ipd-manual.json');
const DAY = 86400000;

// ---------- วันที่ ----------
const dnum = (s) => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return Date.UTC(y, m - 1, d) / DAY; };
const dstr = (n) => new Date(n * DAY).toISOString().slice(0, 10);
const validDate = (v) => v !== null && v !== undefined && /^\d{4}-\d{2}-\d{2}/.test(String(v));
function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
// ปีงบประมาณ (พ.ศ.) -> ช่วงวันที่ เช่น 2570 = 2026-10-01 .. 2027-09-30
function fiscal(fyBE) {
  const fy = Number(fyBE);
  if (!Number.isInteger(fy) || fy < 2550 || fy > 2650) throw Object.assign(new Error('ปีงบประมาณไม่ถูกต้อง'), { status: 400 });
  const y = fy - 543;
  const start = `${y - 1}-10-01`, end = `${y}-09-30`;
  const months = [];
  for (let i = 0; i < 12; i++) {
    const mm = ((9 + i) % 12) + 1, yy = mm >= 10 ? y - 1 : y;
    const key = `${yy}-${String(mm).padStart(2, '0')}`;
    const first = `${key}-01`;
    const last = dstr(Date.UTC(yy, mm, 1) / DAY - 1);
    months.push({ key, first, last });
  }
  return { fy, start, end, months };
}
const checkWard = (w) => {
  if (w === undefined || w === null || w === '') return '';
  if (!/^[A-Za-z0-9_-]{1,10}$/.test(String(w))) throw Object.assign(new Error('รหัสหอผู้ป่วยไม่ถูกต้อง'), { status: 400 });
  return String(w);
};

// ---------- รหัสโรค (HOSxP เก็บ ICD-10 ไม่มีจุด เช่น I639) ----------
const isStroke = (c) => /^I6[0-4]/.test(c);
const strokeType = (c) => (/^I6[0-2]/.test(c) ? 'hem' : /^I63/.test(c) ? 'isc' : 'oth');
const isStemi = (c) => /^I21[0-3]/.test(c);
const isSepsis = (c) => /^(R651|R572)/.test(c);
const isRoad = (c) => /^V(0[1-9]|[1-7]\d|8\d)/.test(c);
const isDead = (r) => ['08', '09'].includes(String(r.dchstts || '').trim()) || ['08', '09'].includes(String(r.dchtype || '').trim());
const rate = (n, d, k) => (d > 0 ? (n / d) * k : null);

// ---------- ค่าเป้าหมาย (แก้ได้ในหน้าบันทึกข้อมูล) ----------
// dir: 'lt' = ต่ำกว่าดี, 'gt' = สูงกว่าดี, 'range' = อยู่ในช่วง
const DEFAULT_TARGETS = {
  rta: { dir: 'lt', value: 0, unit: '% เปลี่ยนแปลง', note: 'ลดลงจากปีฐาน (ติดลบ = ลดลง)' },
  stroke: { dir: 'lt', value: 7, unit: '%' },
  stemi: { dir: 'lt', value: 9, unit: '%' },
  neonatal: { dir: 'lt', value: 3.6, unit: 'ต่อ 1,000' },
  sepsis: { dir: 'lt', value: 26, unit: '%' },
  vap: { dir: 'lt', value: null, unit: 'ต่อ 1,000 วันใช้เครื่อง' },
  cauti: { dir: 'lt', value: null, unit: 'ต่อ 1,000 วันคาสาย' },
  clabsi: { dir: 'lt', value: null, unit: 'ต่อ 1,000 วันคาสาย' },
  ssi: { dir: 'lt', value: null, unit: '%' },
  pi: { dir: 'lt', value: null, unit: 'ต่อ 1,000 วันนอน' },
  fall: { dir: 'lt', value: null, unit: 'ต่อ 1,000 วันนอน' },
  mederr: { dir: 'lt', value: null, unit: 'ต่อ 1,000 วันนอน' },
  txr: { dir: 'lt', value: null, unit: '%' },
  bor: { dir: 'range', min: 80, max: 85, unit: '%' },
  alos: { dir: 'lt', value: null, unit: 'วัน' },
  readmit: { dir: 'lt', value: null, unit: '%' },
  cmi: { dir: 'gt', value: null, unit: '' },
  productivity: { dir: 'range', min: 85, max: 110, unit: '%' },
};

// ---------- ข้อมูลบันทึกเอง ----------
// ช่องข้อมูลรายเดือนต่อหอผู้ป่วย
const MANUAL_FIELDS = ['vent_days', 'vap', 'cath_days', 'cauti', 'cl_days', 'clabsi', 'sx_clean', 'ssi_clean', 'sx_cc', 'ssi_cc',
  'pi_new', 'falls', 'med_err', 'blood_units', 'tx_reactions', 'nurse_req_hours', 'nurse_act_hours'];
function loadManual() {
  try {
    const raw = JSON.parse(fs.readFileSync(MANUAL_FILE, 'utf8'));
    return { records: raw.records || {}, targets: raw.targets || {} };
  } catch { return { records: {}, targets: {} }; }
}
function saveManual(m) {
  fs.mkdirSync(path.dirname(MANUAL_FILE), { recursive: true });
  fs.writeFileSync(MANUAL_FILE, JSON.stringify(m, null, 2), 'utf8');
}
function targetsOf(m) {
  const t = {};
  for (const [k, v] of Object.entries(DEFAULT_TARGETS)) t[k] = { ...v, ...(m.targets[k] || {}) };
  return t;
}

// ---------- หอผู้ป่วย ----------
async function wards(run) {
  const rows = await run('SELECT ward, name, bedcount, real_bedcount, ward_active, is_homeward FROM ward ORDER BY ward');
  return rows.map((w) => ({
    ward: String(w.ward).trim(), name: w.name || w.ward,
    beds: Number(w.real_bedcount) > 0 ? Number(w.real_bedcount) : Number(w.bedcount) || 0,
    bedcount: Number(w.bedcount) || 0, real_bedcount: Number(w.real_bedcount) || 0,
    active: String(w.ward_active || 'Y').trim() !== 'N', homeward: String(w.is_homeward || '').trim() === 'Y',
  }));
}

// ---------- คำนวณ ----------
async function kpi(run, { fy, ward, beds }) {
  const frame = beds === 'frame'; // ฐานเตียง: 'real' = เตียงจริง (real_bedcount) · 'frame' = เตียงตามกรอบ (bedcount)
  const F = fiscal(fy);
  ward = checkWard(ward);
  const prev = fiscal(F.fy - 1);
  const today = todayStr();
  const lastDay = today < F.end ? today : F.end; // ปีปัจจุบัน: นับถึงวันนี้
  if (lastDay < F.start) return { fy: F.fy, empty: true, message: 'ยังไม่ถึงปีงบประมาณนี้' };
  const fetchEnd = dstr(dnum(F.end) + 28); // ดูการกลับมานอนซ้ำหลังสิ้นปีอีก 28 วัน

  const wList = await wards(run);
  const wardParam = ward ? ' AND i.ward = ?' : '';
  const pw = ward ? [ward] : [];

  // ผู้ป่วยใน: นอนคาบเกี่ยวช่วง ปีฐาน..ปีนี้ (+28 วัน)
  const adm = await run(
    `SELECT i.an, i.hn, i.regdate, i.dchdate, i.ward, i.dchstts, i.dchtype, i.adjrw, p.birthday
       FROM ipt i LEFT JOIN patient p ON p.hn = i.hn
      WHERE i.regdate <= ? AND (i.dchdate IS NULL OR i.dchdate >= ?)${wardParam}`,
    [fetchEnd, prev.start, ...pw]
  );
  // รหัสโรค: โรคหลัก (diagtype 1) ทุกราย + รหัสอุบัติเหตุทางถนน V01–V89 + Sepsis R65.1/R57.2
  const dx = await run(
    `SELECT d.an, TRIM(d.diagtype) AS t, TRIM(d.icd10) AS c
       FROM iptdiag d JOIN ipt i ON i.an = d.an
      WHERE i.regdate <= ? AND (i.dchdate IS NULL OR i.dchdate >= ?)${wardParam}
        AND (TRIM(d.diagtype) = '1' OR d.icd10 LIKE 'V%' OR d.icd10 LIKE 'R651%' OR d.icd10 LIKE 'R572%')`,
    [fetchEnd, prev.start, ...pw]
  );
  const D = new Map();
  for (const r of dx) {
    const c = String(r.c || '').toUpperCase().replace(/\./g, '');
    if (!D.has(r.an)) D.set(r.an, { pdx: null, road: false, sepsisCA: false });
    const o = D.get(r.an);
    if (r.t === '1' && !o.pdx) o.pdx = c;
    if (isRoad(c)) o.road = true;
    if (isSepsis(c) && (r.t === '1' || r.t === '2')) o.sepsisCA = true; // โรคหลัก/โรคร่วม = มีตั้งแต่แรกรับ (ไม่ใช่ภาวะแทรกซ้อน 3)
  }
  const A = adm.map((r) => {
    const d = D.get(r.an) || {};
    return {
      an: r.an, hn: r.hn, ward: String(r.ward || '').trim(),
      reg: validDate(r.regdate) ? dnum(r.regdate) : null, dch: validDate(r.dchdate) ? dnum(r.dchdate) : null,
      dead: isDead(r), adjrw: r.adjrw === null || r.adjrw === undefined ? null : Number(r.adjrw),
      birth: validDate(r.birthday) ? dnum(r.birthday) : null,
      pdx: d.pdx || null, road: !!d.road, sepsisCA: !!d.sepsisCA,
    };
  }).filter((a) => a.reg !== null);

  const s0 = dnum(F.start), e0 = dnum(lastDay);
  const monthIdx = (n) => F.months.findIndex((m) => n >= dnum(m.first) && n <= dnum(m.last));
  const inFY = (n) => n !== null && n >= s0 && n <= e0;
  const dch = A.filter((a) => inFY(a.dch)); // จำหน่ายในปีงบ (ถึงวันนี้)
  const zeros = () => Array(12).fill(0);
  const series = (list, pred) => {
    const s = zeros();
    for (const a of list) if (pred(a)) { const i = monthIdx(a.dch); if (i >= 0) s[i]++; }
    return s;
  };
  const sum = (arr) => arr.reduce((x, y) => x + y, 0);
  const pack = (numS, denS, k, extra) => ({
    num: sum(numS), den: sum(denS), value: rate(sum(numS), sum(denS), k),
    monthly: numS.map((n, i) => ({ num: n, den: denS[i], value: rate(n, denS[i], k) })), ...extra,
  });

  // ===== กลุ่ม 1: กระทรวง =====
  // 1) อุบัติเหตุทางถนน: จำนวนผู้ป่วยใน (บาดเจ็บ+เสียชีวิต) เทียบช่วงเดียวกันของปีฐาน
  const prevS = dnum(prev.start), prevE = dnum(prev.start) + (e0 - s0);
  const roadNow = dch.filter((a) => a.road);
  const roadPrev = A.filter((a) => a.dch !== null && a.dch >= prevS && a.dch <= prevE && a.road);
  const roadMonthly = series(dch, (a) => a.road);
  const roadPrevMonthly = zeros();
  for (const a of roadPrev) { const i = Math.floor((new Date(a.dch * DAY).getUTCMonth() + 3) % 12); roadPrevMonthly[i]++; }
  const rta = {
    num: roadNow.length, den: roadPrev.length, dead: roadNow.filter((a) => a.dead).length, prevDead: roadPrev.filter((a) => a.dead).length,
    value: roadPrev.length ? ((roadNow.length - roadPrev.length) / roadPrev.length) * 100 : null,
    monthly: roadMonthly.map((n, i) => ({ num: n, den: roadPrevMonthly[i], value: roadPrevMonthly[i] ? ((n - roadPrevMonthly[i]) / roadPrevMonthly[i]) * 100 : null })),
    compare: { from: prev.start, to: dstr(prevE) },
  };
  // 2) Stroke  3) STEMI  5) Sepsis (community-acquired) — อัตราตายของผู้ป่วยที่จำหน่าย
  const strokeList = dch.filter((a) => a.pdx && isStroke(a.pdx));
  const byType = (t) => { const l = strokeList.filter((a) => strokeType(a.pdx) === t); return { n: l.length, dead: l.filter((a) => a.dead).length }; };
  const stroke = pack(series(strokeList, (a) => a.dead), series(strokeList, () => true), 100,
    { split: { hem: byType('hem'), isc: byType('isc'), oth: byType('oth') } });
  const stemiList = dch.filter((a) => a.pdx && isStemi(a.pdx));
  const stemi = pack(series(stemiList, (a) => a.dead), series(stemiList, () => true), 100);
  const sepsisList = dch.filter((a) => a.sepsisCA);
  const sepsis = pack(series(sepsisList, (a) => a.dead), series(sepsisList, () => true), 100);
  // 4) ทารกแรกเกิดเสียชีวิต อายุ 0–28 วัน ต่อ 1,000 เกิดมีชีพ
  const neoDead = dch.filter((a) => a.dead && a.birth !== null && a.dch - a.birth >= 0 && a.dch - a.birth <= 28);
  const births = await liveBirths(run, F.start, lastDay, F);
  const neonatal = pack(series(neoDead, () => true), births.monthly, 1000, { birthSource: births.source });

  // ===== วันนอน (Patient days) รายเดือน รายหอ =====
  // นับแบบ midnight census: คืนที่อยู่ในโรงพยาบาล (วันรับ..วันก่อนจำหน่าย) · รับและจำหน่ายวันเดียวกัน = 1 วัน
  const pdWard = new Map(); // ward -> [12]
  const addPD = (w, i, n) => { if (!pdWard.has(w)) pdWard.set(w, zeros()); pdWard.get(w)[i] += n; };
  for (const a of A) {
    const endN = a.dch !== null ? a.dch : e0 + 1;
    const from = Math.max(a.reg, s0), to = Math.min(endN - 1, e0);
    if (a.dch !== null && a.dch === a.reg) { if (inFY(a.reg)) addPD(a.ward, monthIdx(a.reg), 1); continue; }
    for (let i = 0; i < 12; i++) {
      const m = F.months[i];
      const lo = Math.max(from, dnum(m.first)), hi = Math.min(to, dnum(m.last));
      if (hi >= lo) addPD(a.ward, i, hi - lo + 1);
    }
  }
  const pdTotal = zeros();
  for (const arr of pdWard.values()) arr.forEach((n, i) => { pdTotal[i] += n; });

  // ===== กลุ่ม 3: เตียง/ทรัพยากร =====
  // BOR = วันนอน / (เตียง × จำนวนวัน) × 100 · ไม่นับ Home ward และหอที่ไม่มีเตียง
  const daysIn = F.months.map((m) => Math.max(0, Math.min(dnum(m.last), e0) - dnum(m.first) + 1));
  const bedOf = (w) => (frame ? w.bedcount : w.beds);
  const bedWards = wList.filter((w) => w.active && !w.homeward && bedOf(w) > 0 && (!ward || w.ward === ward)).map((w) => ({ ...w, beds: bedOf(w) }));
  const borWard = bedWards.map((w) => {
    const pd = pdWard.get(w.ward) || zeros();
    const den = daysIn.map((d) => d * w.beds);
    return { ward: w.ward, name: w.name, beds: w.beds, pd: sum(pd), days: sum(daysIn), value: rate(sum(pd), sum(den), 100), monthly: pd.map((n, i) => rate(n, den[i], 100)) };
  }).filter((x) => x.pd > 0 || x.beds > 0);
  const borNum = zeros(), borDen = zeros();
  for (const w of bedWards) {
    const pd = pdWard.get(w.ward) || zeros();
    pd.forEach((n, i) => { borNum[i] += n; borDen[i] += daysIn[i] * w.beds; });
  }
  const bor = pack(borNum, borDen, 100, { beds: sum(bedWards.map((w) => w.beds)), basis: frame ? 'frame' : 'real', byWard: borWard });
  // ALOS = วันนอนรวมของผู้ป่วยที่จำหน่าย / จำนวนจำหน่าย (รวมเสียชีวิต)
  const los = (a) => Math.max(1, a.dch - a.reg);
  const losS = zeros();
  for (const a of dch) { const i = monthIdx(a.dch); if (i >= 0) losS[i] += los(a); }
  const alos = pack(losS, series(dch, () => true), 1);
  // Readmission 28 วัน: จำหน่าย (ไม่เสียชีวิต) แล้วกลับมานอนใหม่ด้วยโรคหลักเดียวกัน (3 หลักแรก) ภายใน 28 วัน
  const byHn = new Map();
  for (const a of A) { if (!byHn.has(a.hn)) byHn.set(a.hn, []); byHn.get(a.hn).push(a); }
  const readmitted = (a) => {
    if (a.dead || !a.pdx) return false;
    const blk = a.pdx.slice(0, 3);
    return (byHn.get(a.hn) || []).some((b) => b.an !== a.an && b.reg >= a.dch && b.reg - a.dch <= 28 && b.pdx && b.pdx.slice(0, 3) === blk);
  };
  const readmitBase = dch.filter((a) => !a.dead);
  const readmit = pack(series(readmitBase, readmitted), series(readmitBase, () => true), 100);
  // CMI = ผลรวม AdjRW / จำนวนผู้ป่วยที่จำหน่าย (เฉพาะรายที่มีค่า AdjRW)
  const rwList = dch.filter((a) => a.adjrw !== null && a.adjrw > 0);
  const rwS = zeros();
  for (const a of rwList) { const i = monthIdx(a.dch); if (i >= 0) rwS[i] += a.adjrw; }
  const cmi = pack(rwS, series(rwList, () => true), 1, { coverage: { withRw: rwList.length, discharges: dch.length } });

  // ===== กลุ่ม 2 + Productivity: ข้อมูลบันทึกเอง =====
  const M = loadManual();
  const keys = F.months.map((m) => m.key);
  const wardsUsed = ward ? [ward] : wList.filter((w) => w.active).map((w) => w.ward);
  const man = {}; MANUAL_FIELDS.forEach((f) => { man[f] = zeros(); });
  const manPD = zeros(); // วันนอนของหอ-เดือนที่มีการบันทึก (ใช้เป็นตัวหารของอัตราต่อ 1,000 วันนอน)
  let recordCount = 0;
  for (const w of wardsUsed) {
    keys.forEach((k, i) => {
      const rec = M.records[`${w}|${k}`];
      if (!rec) return;
      recordCount++;
      MANUAL_FIELDS.forEach((f) => { man[f][i] += Number(rec[f]) || 0; });
      manPD[i] += (pdWard.get(w) || zeros())[i];
    });
  }
  const ssiNum = man.ssi_clean.map((n, i) => n + man.ssi_cc[i]);
  const ssiDen = man.sx_clean.map((n, i) => n + man.sx_cc[i]);
  const quality = {
    vap: pack(man.vap, man.vent_days, 1000),
    cauti: pack(man.cauti, man.cath_days, 1000),
    clabsi: pack(man.clabsi, man.cl_days, 1000),
    ssi: pack(ssiNum, ssiDen, 100, { clean: { num: sum(man.ssi_clean), den: sum(man.sx_clean), value: rate(sum(man.ssi_clean), sum(man.sx_clean), 100) },
      cc: { num: sum(man.ssi_cc), den: sum(man.sx_cc), value: rate(sum(man.ssi_cc), sum(man.sx_cc), 100) } }),
    pi: pack(man.pi_new, manPD, 1000),
    fall: pack(man.falls, manPD, 1000),
    mederr: pack(man.med_err, manPD, 1000),
    txr: pack(man.tx_reactions, man.blood_units, 100),
  };
  const productivity = pack(man.nurse_req_hours, man.nurse_act_hours, 100);

  return {
    fy: F.fy, start: F.start, end: F.end, lastDay, months: F.months.map((m) => m.key), ward,
    wardName: ward ? (wList.find((w) => w.ward === ward) || {}).name || ward : null,
    counts: { admissions: A.filter((a) => inFY(a.reg)).length, discharges: dch.length, patientDays: sum(pdTotal), deaths: dch.filter((a) => a.dead).length },
    moph: { rta, stroke, stemi, neonatal, sepsis },
    quality, manual: { records: recordCount, possible: wardsUsed.length * keys.filter((k, i) => daysIn[i] > 0).length },
    beds: { bor, alos, readmit, cmi, productivity },
    patientDays: { total: sum(pdTotal), monthly: pdTotal },
    targets: targetsOf(M),
  };
}

// เกิดมีชีพในโรงพยาบาล (ตัวหารทารกแรกเกิด): ipt_newborn (ไม่ใช่ dead) · ถ้าไม่มี ใช้ ipt_labour_infant
async function liveBirths(run, start, end, F) {
  const monthly = Array(12).fill(0);
  const put = (rows) => { for (const r of rows) { const k = String(r.d).slice(0, 7); const i = F.months.findIndex((m) => m.key === k); if (i >= 0) monthly[i] += Number(r.n); } };
  let source = 'ipt_newborn';
  try {
    put(await run(`SELECT born_date AS d, COUNT(*) AS n FROM ipt_newborn WHERE born_date BETWEEN ? AND ? AND (dead IS NULL OR dead <> 'Y') GROUP BY born_date`, [start, end]));
  } catch { /* ไม่มีตาราง */ }
  if (!monthly.some((n) => n > 0)) {
    source = 'ipt_labour_infant';
    try {
      put(await run(`SELECT birth_date AS d, COUNT(*) AS n FROM ipt_labour_infant WHERE birth_date BETWEEN ? AND ? AND (infant_dchstts IS NULL OR infant_dchstts <> '08') GROUP BY birth_date`, [start, end]));
    } catch { /* ไม่มีตาราง */ }
  }
  return { monthly, source };
}

// ---------- บันทึกข้อมูลรายเดือน ----------
async function manualGet(run, { fy, ward }) {
  const F = fiscal(fy);
  ward = checkWard(ward);
  if (!ward) throw Object.assign(new Error('กรุณาเลือกหอผู้ป่วย'), { status: 400 });
  const M = loadManual();
  return {
    fy: F.fy, ward, fields: MANUAL_FIELDS,
    months: F.months.map((m) => ({ key: m.key, values: M.records[`${ward}|${m.key}`] || null })),
    targets: targetsOf(M),
  };
}
async function manualSave(run, { ward, month, values }) {
  ward = checkWard(ward);
  if (!ward || !/^\d{4}-\d{2}$/.test(String(month || ''))) throw Object.assign(new Error('ข้อมูลไม่ถูกต้อง'), { status: 400 });
  const M = loadManual();
  const key = `${ward}|${month}`;
  if (values === null) delete M.records[key];
  else {
    const rec = {};
    for (const f of MANUAL_FIELDS) {
      const n = Number(values && values[f]);
      if (!Number.isFinite(n) || n < 0 || n > 1e7) throw Object.assign(new Error(`ค่าไม่ถูกต้อง: ${f}`), { status: 400 });
      rec[f] = n;
    }
    rec.updated = new Date().toISOString();
    M.records[key] = rec;
  }
  saveManual(M);
  return { ok: true };
}
async function targetsSave(run, { targets }) {
  if (!targets || typeof targets !== 'object') throw Object.assign(new Error('ข้อมูลไม่ถูกต้อง'), { status: 400 });
  const M = loadManual();
  const num = (v) => (v === '' || v === null || v === undefined ? null : Number(v));
  for (const [k, def] of Object.entries(DEFAULT_TARGETS)) {
    const t = targets[k];
    if (!t) continue;
    const o = {};
    for (const f of def.dir === 'range' ? ['min', 'max'] : ['value']) {
      const n = num(t[f]);
      if (n !== null && !Number.isFinite(n)) throw Object.assign(new Error('ค่าเป้าหมายไม่ถูกต้อง'), { status: 400 });
      o[f] = n;
    }
    M.targets[k] = o;
  }
  saveManual(M);
  return { targets: targetsOf(M) };
}
async function wardList(run) {
  return (await wards(run)).filter((w) => w.active);
}

module.exports = { kpi, wardList, manualGet, manualSave, targetsSave };
