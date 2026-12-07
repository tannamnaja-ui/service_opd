// ตัวเชื่อมต่อฐานข้อมูล MySQL / PostgreSQL (เชื่อมตรง)
const mysql = require('mysql2/promise');
const { Pool, types } = require('pg');

// ให้ PostgreSQL คืนค่า DATE / TIME / TIMESTAMP เป็น string เหมือน MySQL (dateStrings)
types.setTypeParser(1082, (v) => v); // date
types.setTypeParser(1083, (v) => v); // time
types.setTypeParser(1114, (v) => v); // timestamp
types.setTypeParser(20, (v) => Number(v)); // bigint (count)
types.setTypeParser(1700, (v) => Number(v)); // numeric

let pool = null;
let poolKey = '';

function keyOf(db) {
  return JSON.stringify([db.type, db.host, db.port, db.database, db.user, db.password]);
}

function createPool(db) {
  if (db.type === 'postgresql') {
    const p = new Pool({
      host: db.host, port: Number(db.port) || 5432, database: db.database,
      user: db.user, password: db.password, max: 10,
      connectionTimeoutMillis: 10000, idleTimeoutMillis: 30000,
      keepAlive: true,
    });
    // ฐานข้อมูลตัดการเชื่อมต่อที่ว่างอยู่ (ECONNRESET) -> pool ทิ้ง connection นั้นเอง ไม่ต้องให้ server ล้ม
    p.on('error', (e) => console.warn('[db] idle connection error:', e.code || e.message));
    return { type: 'postgresql', p };
  }
  return {
    type: 'mysql',
    p: mysql.createPool({
      host: db.host, port: Number(db.port) || 3306, database: db.database,
      user: db.user, password: db.password, connectionLimit: 10,
      connectTimeout: 10000, dateStrings: true, charset: 'utf8mb4',
    }),
  };
}

function getPool(db) {
  const k = keyOf(db);
  if (!pool || poolKey !== k) {
    if (pool) pool.p.end().catch(() => {});
    pool = createPool(db);
    poolKey = k;
  }
  return pool;
}

// แปลง ? เป็น $1, $2 สำหรับ PostgreSQL
function toPg(sql) {
  let i = 0;
  return sql.replace(/\?/g, () => '$' + ++i);
}

async function runOn(pl, sql, params = []) {
  if (pl.type === 'postgresql') {
    const r = await pl.p.query(toPg(sql), params);
    return r.rows;
  }
  const [rows] = await pl.p.query(sql, params);
  return rows;
}

async function query(db, sql, params) {
  return runOn(getPool(db), sql, params);
}

// ทดสอบการเชื่อมต่อด้วย connection ชั่วคราว (ไม่กระทบ pool หลัก)
async function test(db) {
  const pl = createPool(db);
  try {
    const rows = await runOn(pl, 'SELECT VERSION() AS version');
    return rows[0] && (rows[0].version || rows[0].VERSION);
  } finally {
    pl.p.end().catch(() => {});
  }
}

async function queryTemp(db, sql, params) {
  const pl = createPool(db);
  try { return await runOn(pl, sql, params); } finally { pl.p.end().catch(() => {}); }
}

function reset() {
  if (pool) pool.p.end().catch(() => {});
  pool = null; poolKey = '';
}

module.exports = { query, test, queryTemp, reset };
