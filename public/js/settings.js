(function () {
  const $ = (id) => document.getElementById(id);
  const alertEl = $('alert');
  let hasPassword = false;

  function typeVal() { return document.querySelector('input[name=type]:checked').value; }
  function form() {
    return {
      db: { type: typeVal(), host: $('host').value, port: $('port').value, database: $('database').value, user: $('user').value, password: $('password').value },
      hospcode: $('hospcode').value.trim(),
      apiToken: $('apiToken').value.trim(),
    };
  }

  // โหลดค่าที่บันทึกไว้
  API.get('/api/config').then((c) => {
    const d = c.db || {};
    document.querySelector(`input[name=type][value="${d.type === 'postgresql' ? 'postgresql' : 'mysql'}"]`).checked = true;
    $('host').value = d.host || '';
    $('port').value = d.port || (d.type === 'postgresql' ? 5432 : 3306);
    $('database').value = d.database || '';
    $('user').value = d.user || '';
    hasPassword = !!d.hasPassword;
    if (hasPassword) $('password').placeholder = '•••••• (เว้นว่างเพื่อใช้รหัสเดิม)';
    $('hospcode').value = c.hospcode || '';
    $('apiToken').value = c.apiToken || '';
  }).catch((e) => API.showAlert(alertEl, e.message, false));

  // เปลี่ยนประเภทแล้วปรับ port อัตโนมัติ (ถ้ายังเป็นค่า default)
  document.querySelectorAll('input[name=type]').forEach((r) => r.addEventListener('change', () => {
    const p = $('port').value;
    if (!p || p === '3306' || p === '5432') $('port').value = typeVal() === 'postgresql' ? 5432 : 3306;
  }));

  $('btnTest').addEventListener('click', async () => {
    try {
      const r = await API.busy($('btnTest'), () => API.post('/api/config/test', form()));
      API.showAlert(alertEl, r.message + (r.hospcode ? ` · รหัสสถานพยาบาล ${r.hospcode}` : ''), r.ok);
      if (r.ok && r.hospcode && !$('hospcode').value) $('hospcode').value = r.hospcode;
    } catch (e) { API.showAlert(alertEl, e.message, false); }
  });

  $('btnGen').addEventListener('click', async () => {
    const cur = $('apiToken').value;
    if (cur && !confirm('สร้าง Token ใหม่? Token เดิมจะใช้งานไม่ได้หลังบันทึก')) return;
    try {
      const r = await API.busy($('btnGen'), () => API.post('/api/config/token', { hospcode: $('hospcode').value }));
      $('apiToken').value = r.token;
      API.showAlert(alertEl, 'สร้าง Token แล้ว กรุณากด "บันทึกข้อมูลเชื่อมต่อ"', true);
    } catch (e) { API.showAlert(alertEl, e.message, false); }
  });

  $('btnCopy').addEventListener('click', async () => {
    const v = $('apiToken').value;
    if (!v) return;
    try { await navigator.clipboard.writeText(v); } catch { $('apiToken').select(); document.execCommand('copy'); }
    API.showAlert(alertEl, 'คัดลอก Token แล้ว', true);
  });

  $('cfgForm').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try {
      await API.busy($('btnSave'), () => API.post('/api/config', form()));
      API.S.clear(); // token อาจเปลี่ยน ให้ login ใหม่
      location.href = '/';
    } catch (e) { API.showAlert(alertEl, e.message, false); }
  });
})();
