// อ่าน/บันทึกค่าการเชื่อมต่อไว้ที่ data/config.json
// ตัวติดตั้ง Windows กำหนด SERVICE_OPD_DATA = C:/ProgramData/ServiceOPD (Program Files เขียนไม่ได้)
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = process.env.SERVICE_OPD_DATA || path.join(__dirname, '..', 'data');
const FILE = path.join(DATA_DIR, 'config.json');

const DEFAULTS = {
  db: { type: 'mysql', host: '', port: 3306, database: '', user: '', password: '' },
  hospcode: '',
  apiToken: '',
};

function load() {
  try {
    const raw = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    return { ...DEFAULTS, ...raw, db: { ...DEFAULTS.db, ...(raw.db || {}) } };
  } catch {
    return JSON.parse(JSON.stringify(DEFAULTS));
  }
}

function save(cfg) {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(cfg, null, 2), 'utf8');
}

// token = รหัสสถานพยาบาล + รหัสสุ่ม 10 หลัก (A-Z, 0-9)
function generateToken(hospcode) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(10);
  let rnd = '';
  for (let i = 0; i < 10; i++) rnd += chars[bytes[i] % chars.length];
  return String(hospcode).trim() + rnd;
}

function isDbConfigured(cfg) {
  const d = cfg.db || {};
  return !!(d.host && d.database && d.user);
}

module.exports = { load, save, generateToken, isDbConfigured, DATA_DIR };
