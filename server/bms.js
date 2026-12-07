// BMS Session: ตรวจสอบ session กับ HOSxP และรัน SQL ผ่าน HOSxP API
// อ้างอิง BMS-SESSION-SPECIFICATION.md
const PASTE_JSON_URL = 'https://hosxp.net/phapi/PasteJSON';
const TIMEOUT = 30000;

async function fetchJson(url, opts = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT);
  try {
    const res = await fetch(url, { ...opts, signal: ctrl.signal });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not json */ }
    return { status: res.status, json, text };
  } finally {
    clearTimeout(t);
  }
}

function extractConnectionConfig(result = {}) {
  const kv = result.key_value || {};
  const ui = result.user_info || {};
  const apiUrl = kv['hosxp.api_url'] || ui['hosxp.api_url'] || ui.bms_url || '';
  const apiAuthKey = kv['hosxp.api_auth_key'] || ui['hosxp.api_auth_key'] || ui.bms_session_code || '';
  return { apiUrl: String(apiUrl).replace(/\/+$/, ''), apiAuthKey };
}

async function retrieveBmsSession(sessionId) {
  const url = `${PASTE_JSON_URL}?Action=GET&code=${encodeURIComponent(sessionId)}`;
  const { json } = await fetchJson(url);
  if (!json) throw new Error('ไม่สามารถอ่านข้อมูล BMS Session ได้');
  if (json.MessageCode === 500) throw new Error('BMS Session หมดอายุ กรุณาเปิดจาก HOSxP ใหม่');
  if (json.MessageCode !== 200) throw new Error(json.Message || 'BMS Session ไม่ถูกต้อง');
  const result = json.result || {};
  const conn = extractConnectionConfig(result);
  if (!conn.apiUrl || !conn.apiAuthKey) throw new Error('BMS Session ไม่มีข้อมูลการเชื่อมต่อ API');
  return { userInfo: result.user_info || {}, conn };
}

function minifySql(sql) {
  return sql.replace(/--[^\n]*/g, ' ').replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\s+/g, ' ').trim();
}

// รัน SQL ผ่าน {apiUrl}/api/sql (ไม่รองรับ parameter จึงต้องแทนค่าที่ตรวจสอบแล้วลงใน SQL)
async function executeSql(conn, sql, params = []) {
  let i = 0;
  const finalSql = minifySql(sql).replace(/\?/g, () => {
    const v = params[i++];
    if (v === null || v === undefined) return 'NULL';
    if (typeof v === 'number') return String(v);
    return "'" + String(v).replace(/\\/g, '\\\\').replace(/'/g, "''") + "'";
  });
  const url = `${conn.apiUrl}/api/sql?sql=${encodeURIComponent(finalSql)}&app=BMS.ServiceOPD`;
  const { status, json, text } = await fetchJson(url, {
    headers: { Authorization: `Bearer ${conn.apiAuthKey}` },
  });
  if (status === 401) throw new Error('BMS API: ไม่ได้รับอนุญาต (session อาจหมดอายุ)');
  if (status === 502) throw new Error('BMS API: Bad Gateway (tunnel มีปัญหา)');
  if (status !== 200 || !json) throw new Error(`BMS API error ${status}: ${(text || '').slice(0, 200)}`);
  if (json.MessageCode && json.MessageCode !== 200) throw new Error(json.Message || 'BMS API error');
  return json.data || [];
}

module.exports = { retrieveBmsSession, executeSql };
