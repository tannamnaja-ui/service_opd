// ตัวช่วยเรียก API + เข้ารหัสเส้นทาง API (path) ด้วย AES-256-CBC
(function () {
  const S = {
    get session() { return localStorage.getItem('opd.session') || ''; },
    get token() { return localStorage.getItem('opd.token') || ''; },
    get user() { try { return JSON.parse(localStorage.getItem('opd.user') || 'null'); } catch { return null; } },
    get kind() { return localStorage.getItem('opd.kind') || ''; },
    save(r) {
      localStorage.setItem('opd.session', r.session);
      localStorage.setItem('opd.token', r.apiToken);
      localStorage.setItem('opd.user', JSON.stringify(r.user || {}));
      localStorage.setItem('opd.kind', r.kind || '');
    },
    clear() { ['opd.session', 'opd.token', 'opd.user', 'opd.kind'].forEach((k) => localStorage.removeItem(k)); },
  };

  async function request(method, url, body, headers = {}) {
    const h = { ...headers };
    if (body !== undefined) h['Content-Type'] = 'application/json';
    if (S.session) h['Authorization'] = 'Bearer ' + S.session;
    let res;
    try {
      res = await fetch(url, { method, headers: h, body: body !== undefined ? JSON.stringify(body) : undefined });
    } catch {
      throw new Error('ไม่สามารถติดต่อเซิร์ฟเวอร์ได้');
    }
    let json = null;
    try { json = await res.json(); } catch { /* ignore */ }
    if (!res.ok || !json || json.ok === false) {
      const err = new Error((json && json.message) || 'เกิดข้อผิดพลาด (' + res.status + ')');
      err.status = res.status;
      throw err;
    }
    return json;
  }

  function b64url(wordArray) {
    return CryptoJS.enc.Base64.stringify(wordArray).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  // เข้ารหัส {action, params} เป็นเส้นทาง /api/x/<cipher>
  function encryptPath(action, params) {
    const key = CryptoJS.SHA256(S.token);
    const iv = CryptoJS.lib.WordArray.random(16);
    const plain = JSON.stringify({ a: action, p: params || {}, t: Date.now() });
    const enc = CryptoJS.AES.encrypt(plain, key, { iv, mode: CryptoJS.mode.CBC, padding: CryptoJS.pad.Pkcs7 });
    return '/api/x/' + b64url(iv.clone().concat(enc.ciphertext));
  }

  async function data(action, params) {
    try {
      const r = await request('GET', encryptPath(action, params), undefined, { 'X-API-Token': S.token });
      return r.data;
    } catch (e) {
      if (e.status === 401 || e.status === 403) { S.clear(); location.href = '/'; }
      throw e;
    }
  }

  const cookie = {
    set(name, val, days) {
      const exp = new Date(Date.now() + days * 864e5).toUTCString();
      document.cookie = `${name}=${encodeURIComponent(val)}; expires=${exp}; path=/; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`;
    },
    get(name) {
      const m = document.cookie.match(new RegExp('(?:^|; )' + name.replace(/[-.]/g, '\\$&') + '=([^;]*)'));
      return m ? decodeURIComponent(m[1]) : '';
    },
    remove(name) { document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`; },
  };

  function showAlert(el, msg, ok) {
    el.textContent = msg;
    el.className = 'alert show ' + (ok ? 'ok' : 'err');
  }

  async function busy(btn, fn) {
    const html = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span> ' + btn.textContent.trim();
    try { return await fn(); } finally { btn.disabled = false; btn.innerHTML = html; }
  }

  window.API = {
    S, cookie, showAlert, busy, data,
    get: (u) => request('GET', u),
    post: (u, b) => request('POST', u, b || {}),
  };
})();
