(function () {
  const alertEl = document.getElementById('alert');
  const BMS_COOKIE = 'bms-session-id';

  // แสดง/ซ่อนรหัสผ่าน
  document.getElementById('btnEye').addEventListener('click', () => {
    const p = document.getElementById('password');
    p.type = p.type === 'password' ? 'text' : 'password';
  });

  // ชื่อโรงพยาบาล + สถานะการเชื่อมต่อฐานข้อมูล
  API.get('/api/info').then((i) => {
    const box = document.getElementById('connStatus');
    const txt = document.getElementById('connText');
    if (!i.configured) { box.className = 'conn-status err'; txt.textContent = 'ยังไม่ได้ตั้งค่าการเชื่อมต่อฐานข้อมูล'; return; }
    const db = i.type === 'postgresql' ? 'postgresql' : 'mysql';
    if (i.connected) { box.className = 'conn-status ok'; txt.textContent = `เชื่อมต่อฐานข้อมูลแล้ว (${db} · ${i.host})`; }
    else { box.className = 'conn-status err'; txt.textContent = `เชื่อมต่อฐานข้อมูลไม่ได้ (${db} · ${i.host})`; }
    if (i.hospname) document.getElementById('hospLine').textContent = `งานผู้ป่วยนอก · ${i.hospname}`;
  }).catch(() => {
    document.getElementById('connStatus').className = 'conn-status err';
    document.getElementById('connText').textContent = 'ไม่สามารถติดต่อเซิร์ฟเวอร์ได้';
  });

  function done(r) {
    API.S.save(r);
    location.href = '/index';
  }

  // ถ้ายังมี session อยู่ ให้เข้าหน้าหลักเลย
  if (API.S.session) {
    API.get('/api/auth/me').then(() => (location.href = '/index')).catch(() => { API.S.clear(); start(); });
  } else start();

  function start() {
    // BMS Session: URL ?bms-session-id=  ->  cookie (7 วัน)
    const url = new URL(location.href);
    const fromUrl = url.searchParams.get('bms-session-id');
    if (fromUrl) {
      API.cookie.set(BMS_COOKIE, fromUrl, 7);
      url.searchParams.delete('bms-session-id');
      history.replaceState(null, '', url.pathname + url.search);
    }
    const sid = fromUrl || API.cookie.get(BMS_COOKIE);
    if (sid) {
      document.getElementById('bmsId').value = sid;
      bmsLogin(sid, true);
    }
  }

  async function bmsLogin(sid, auto) {
    const btn = document.getElementById('btnBms');
    try {
      if (auto) API.showAlert(alertEl, 'กำลังตรวจสอบ BMS Session...', true);
      const r = await API.busy(btn, () => API.post('/api/auth/bms', { sessionId: sid }));
      API.cookie.set(BMS_COOKIE, sid, 7);
      done(r);
    } catch (e) {
      API.cookie.remove(BMS_COOKIE);
      API.showAlert(alertEl, e.message, false);
    }
  }

  document.getElementById('loginForm').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const btn = document.getElementById('btnLogin');
    try {
      const r = await API.busy(btn, () => API.post('/api/auth/login', {
        username: document.getElementById('username').value,
        password: document.getElementById('password').value,
      }));
      done(r);
    } catch (e) {
      API.showAlert(alertEl, e.message, false);
    }
  });

  document.getElementById('bmsForm').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const sid = document.getElementById('bmsId').value.trim();
    if (!sid) return API.showAlert(alertEl, 'กรุณาใส่ BMS Session ID', false);
    bmsLogin(sid, false);
  });
})();
