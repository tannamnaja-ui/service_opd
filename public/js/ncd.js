// NCD ปี 70 — ตัวชี้วัดกลุ่มโรคไม่ติดต่อเรื้อรัง (DM / HT / CKD)
(function () {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (n) => Number(n || 0).toLocaleString('th-TH');
  const alertEl = $('alert');

  // ---------- auth ----------
  if (!API.S.session || !API.S.token) { location.href = '/'; return; }
  API.get('/api/auth/me').catch(() => { API.S.clear(); location.href = '/'; });
  const user = API.S.user || {};
  $('userName').textContent = user.name || '-';
  $('userKind').textContent = API.S.kind === 'bms' ? 'BMS Session' : 'HOSxP User';
  $('avatar').textContent = (user.name || '?').trim().charAt(0);
  $('btnLogout').onclick = async () => {
    try { await API.post('/api/auth/logout'); } catch { /* ignore */ }
    API.S.clear(); API.cookie.remove('bms-session-id'); location.href = '/';
  };
  let hospName = '';
  API.get('/api/info').then((i) => { hospName = i.hospname || ''; subLine(); }).catch(() => {});

  // ---------- tooltip ----------
  const tip = $('tip');
  document.addEventListener('mousemove', (e) => {
    const t = e.target.closest('[data-tip]');
    if (!t) { tip.style.display = 'none'; return; }
    tip.innerHTML = t.dataset.tip; tip.style.display = 'block';
    tip.style.left = Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8) + 'px';
    tip.style.top = Math.min(e.clientY + 14, innerHeight - tip.offsetHeight - 8) + 'px';
  });

  // ---------- ปีงบประมาณ ----------
  const now = new Date();
  const curFY = (now.getMonth() >= 9 ? now.getFullYear() + 1 : now.getFullYear()) + 543;
  for (let y = curFY; y >= 2566; y--) $('fy').insertAdjacentHTML('beforeend', `<option value="${y}">${y}${y === curFY ? ' (ปัจจุบัน)' : ''}</option>`);
  $('fy').value = String(curFY >= 2570 ? 2570 : curFY);
  const thDate = (s) => { if (!s) return '–'; const [y, m, d] = s.split('-').map(Number); return `${d} ${['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'][m - 1]} ${y + 543}`; };

  // ---------- นิยามตัวชี้วัด + About ----------
  const PCT = { suffix: '%', dp: 2 };
  const SRC_DM = 'ทะเบียนคลินิกเบาหวาน (<code>clinicmember</code> ตามคลินิกในเมนูตั้งค่า)';
  const ACTIVE_DM = 'ผู้ป่วยในทะเบียน <b>คลินิกเบาหวาน</b> ที่ยังรักษาอยู่ และ <b>มารับบริการในปีงบอย่างน้อย 1 ครั้ง</b>';
  const ACTIVE_HT = 'ผู้ป่วยในทะเบียน <b>คลินิกความดันโลหิตสูง</b> ที่ยังรักษาอยู่ และ <b>มารับบริการในปีงบอย่างน้อย 1 ครั้ง</b>';
  const KPIS = [
    // ===== กลุ่ม 1 คัดกรอง =====
    { id: 'dmScreen', group: 'screening', path: 'screening.dmScreen', title: 'การคัดกรองเบาหวานในประชากรอายุ 35 ปีขึ้นไป', fmt: PCT, numLbl: 'ได้รับการคัดกรอง', denLbl: 'กลุ่มเป้าหมาย',
      segs: (o) => [['ปกติ < 100', o.normal, 'ok'], ['เสี่ยง 100–125', o.risk, 'warn'], ['สงสัยป่วย ≥ 126', o.suspect, 'bad'], ['ยังไม่คัดกรอง', o.den - o.num, 'nil']],
      about: {
        def: 'สัดส่วนผู้ที่อายุ 35 ปีขึ้นไปที่ยังไม่เป็นเบาหวาน ได้รับการตรวจระดับน้ำตาลในเลือดขณะอดอาหาร (FPG) ในปีงบ',
        formula: '(ผู้ได้รับการตรวจ FPG ÷ กลุ่มเป้าหมาย) × 100',
        num: 'กลุ่มเป้าหมายที่มีผล <b>FBS / FPG</b> ในปีงบอย่างน้อย 1 ครั้ง จาก lab (<code>lab_order</code> รายการที่ชื่อมี FBS / Fasting) หรือช่อง <code>opdscreen.fbs</code> ที่หน้าซักประวัติ · แยกผลตามค่า <b>สูงสุด</b>: ปกติ &lt; 100 · เสี่ยง 100–125 · สงสัยป่วย ≥ 126 mg/dL',
        den: 'ผู้มารับบริการ OPD ในปีงบ (<code>ovst</code>) อายุ ≥ 35 ปี ณ 1 ต.ค. ที่ <b>ไม่อยู่ในทะเบียนคลินิกเบาหวาน</b> และ <b>ไม่เคยได้รับวินิจฉัย E10–E14</b> ใน 5 ปีก่อนเริ่มปีงบ',
        source: '<code>ovst</code>, <code>patient</code>, <code>ovstdiag</code>, <code>clinicmember</code>, <code>lab_head</code>/<code>lab_order</code>, <code>opdscreen</code>',
        note: 'โรงพยาบาลไม่มีข้อมูลประชากรตามเขตรับผิดชอบ (<code>person.house_regist_type_id</code> เป็นนอกเขตทั้งหมด) จึงใช้ <b>ผู้มารับบริการ</b> เป็นฐานแทนประชากร · ต่างจาก HDC ที่ใช้ประชากรในเขต (Type area 1, 3) และข้อมูลแฟ้ม NCDSCREEN',
      } },
    { id: 'htScreen', group: 'screening', path: 'screening.htScreen', title: 'การคัดกรองความดันโลหิตสูงในประชากรอายุ 35 ปีขึ้นไป', fmt: PCT, numLbl: 'ได้รับการวัดความดัน', denLbl: 'กลุ่มเป้าหมาย',
      segs: (o) => [['ปกติ < 120/80', o.normal, 'ok'], ['เสี่ยง 120–139 / 80–89', o.risk, 'warn'], ['สงสัยป่วย ≥ 140/90', o.suspect, 'bad'], ['ยังไม่วัด', o.den - o.num, 'nil']],
      about: {
        def: 'สัดส่วนผู้ที่อายุ 35 ปีขึ้นไปที่ยังไม่เป็นความดันโลหิตสูง ได้รับการวัดความดันโลหิตในปีงบ',
        formula: '(ผู้ได้รับการวัดความดัน ÷ กลุ่มเป้าหมาย) × 100',
        num: 'กลุ่มเป้าหมายที่มีค่า <code>opdscreen.bps</code> / <code>bpd</code> ในปีงบ · ถ้ามี <b>ครั้งใดครั้งหนึ่ง ≥ 140/90</b> = สงสัยป่วย · มีค่า 120–139 หรือ 80–89 = เสี่ยง · นอกนั้นปกติ',
        den: 'ผู้มารับบริการ OPD ในปีงบ อายุ ≥ 35 ปี ที่ <b>ไม่อยู่ในทะเบียนคลินิกความดันโลหิตสูง</b> และ <b>ไม่เคยได้รับวินิจฉัย I10–I15</b> ใน 5 ปีก่อนเริ่มปีงบ',
        source: '<code>ovst</code>, <code>patient</code>, <code>ovstdiag</code>, <code>clinicmember</code>, <code>opdscreen</code>',
        note: 'ใช้ผู้มารับบริการเป็นฐานแทนประชากรในเขต (เหตุผลเดียวกับการคัดกรองเบาหวาน) · ค่าความดันที่ผิดปกติชัดเจน (SBP ≤ 40 หรือ ≥ 300) ไม่นำมาคิด',
      } },
    { id: 'dmFollow', group: 'screening', path: 'screening.dmFollow', title: 'กลุ่มสงสัยป่วยเบาหวานได้รับการติดตามยืนยันวินิจฉัย', fmt: PCT, numLbl: 'ติดตามแล้ว', denLbl: 'สงสัยป่วย',
      segs: (o) => [['วินิจฉัยแล้ว', o.dx, 'ok'], ['ตรวจซ้ำแล้ว ยังไม่วินิจฉัย', o.retest, 'warn'], ['ยังไม่ได้ติดตาม', o.none, 'bad']],
      link: 'follow-dm',
      about: {
        def: 'ผู้ที่คัดกรองพบ FPG ≥ 126 mg/dL ได้รับการตรวจซ้ำ / วินิจฉัยยืนยัน',
        formula: '((วินิจฉัยแล้ว + ตรวจซ้ำแล้ว) ÷ ผู้สงสัยป่วยเบาหวาน) × 100',
        num: '<b>วินิจฉัยแล้ว</b> = มีรหัส E10–E14 ใน <code>ovstdiag</code> หรือขึ้นทะเบียนคลินิกเบาหวาน <b>ตั้งแต่วันที่พบค่าสูง</b> · <b>ตรวจซ้ำแล้ว</b> = มีผล FPG ครั้งใหม่ <b>หลัง</b> วันที่พบค่าสูง แต่ยังไม่วินิจฉัย',
        den: 'ผู้ที่อยู่ในกลุ่มคัดกรองเบาหวาน และมีผล FPG ≥ 126 mg/dL ครั้งแรกในปีงบ',
        source: '<code>lab_order</code>, <code>opdscreen.fbs</code>, <code>ovstdiag</code>, <code>clinicmember.regdate</code>',
        note: 'รายชื่อผู้ที่ยังไม่ได้ติดตาม ดูได้ที่เมนู “รายชื่อสงสัยป่วยรอติดตาม”',
      } },
    { id: 'htFollow', group: 'screening', path: 'screening.htFollow', title: 'กลุ่มสงสัยป่วยความดันโลหิตสูงได้รับการติดตามยืนยันวินิจฉัย', fmt: PCT, numLbl: 'ติดตามแล้ว', denLbl: 'สงสัยป่วย',
      segs: (o) => [['วินิจฉัยแล้ว', o.dx, 'ok'], ['วัดซ้ำแล้ว ยังไม่วินิจฉัย', o.retest, 'warn'], ['ยังไม่ได้ติดตาม', o.none, 'bad']],
      link: 'follow-ht',
      about: {
        def: 'ผู้ที่คัดกรองพบความดันโลหิต ≥ 140/90 mmHg ได้รับการวัดซ้ำ / วินิจฉัยยืนยัน (เช่น Home BP, วัดซ้ำที่สถานบริการ)',
        formula: '((วินิจฉัยแล้ว + วัดซ้ำแล้ว) ÷ ผู้สงสัยป่วยความดันโลหิตสูง) × 100',
        num: '<b>วินิจฉัยแล้ว</b> = มีรหัส I10–I15 หรือขึ้นทะเบียนคลินิกความดัน <b>ตั้งแต่วันที่พบค่าสูง</b> · <b>วัดซ้ำแล้ว</b> = มีการวัดความดันครั้งใหม่ <b>ในวันหลัง</b> จากวันที่พบค่าสูง แต่ยังไม่วินิจฉัย',
        den: 'ผู้ที่อยู่ในกลุ่มคัดกรองความดัน และมีค่า ≥ 140/90 ครั้งแรกในปีงบ',
        source: '<code>opdscreen</code>, <code>ovstdiag</code>, <code>clinicmember.regdate</code>',
        note: 'การวัดความดันที่บ้าน (Home BP) ที่ไม่ได้บันทึกใน HOSxP จะไม่ถูกนับ',
      } },
    { id: 'dmIncidence', group: 'screening', path: 'screening.dmIncidence', title: 'ผู้ป่วยเบาหวานรายใหม่จากกลุ่มเสี่ยงเบาหวานปีที่ผ่านมา', fmt: PCT, numLbl: 'ป่วยรายใหม่', denLbl: 'กลุ่มเสี่ยงปีก่อน',
      about: {
        def: 'สัดส่วนกลุ่มเสี่ยงเบาหวาน (Pre-diabetes) ของปีงบก่อน ที่กลายเป็นผู้ป่วยรายใหม่ในปีงบนี้ — <b>ยิ่งต่ำยิ่งดี</b>',
        formula: '(ผู้ป่วยเบาหวานรายใหม่ที่มาจากกลุ่มเสี่ยง ÷ กลุ่มเสี่ยงเบาหวานปีก่อน) × 100',
        num: 'กลุ่มเสี่ยงที่ได้รับวินิจฉัย E10–E14 <b>ครั้งแรก</b> ในปีงบนี้ (ไม่เคยมีรหัสนี้ใน 5 ปีก่อน)',
        den: 'ผู้ที่มีค่า FPG สูงสุดในปีงบก่อนอยู่ในช่วง <b>100–125 mg/dL</b> และยังไม่เคยวินิจฉัย / ไม่อยู่ในทะเบียนเบาหวานก่อนเริ่มปีงบนี้',
        source: '<code>lab_order</code>, <code>opdscreen.fbs</code>, <code>ovstdiag</code>, <code>clinicmember</code>',
        note: 'ปีปัจจุบันเป็นค่าสะสมถึงวันล่าสุด จะเพิ่มขึ้นตามเวลา · ไม่นับผู้ที่ไปวินิจฉัยที่สถานบริการอื่น',
      } },
    { id: 'htIncidence', group: 'screening', path: 'screening.htIncidence', title: 'ผู้ป่วยความดันโลหิตสูงรายใหม่จากกลุ่มเสี่ยงปีที่ผ่านมา', fmt: PCT, numLbl: 'ป่วยรายใหม่', denLbl: 'กลุ่มเสี่ยงปีก่อน',
      about: {
        def: 'สัดส่วนกลุ่มเสี่ยงความดันโลหิตสูง (Pre-hypertension) ของปีงบก่อน ที่กลายเป็นผู้ป่วยรายใหม่ในปีงบนี้ — <b>ยิ่งต่ำยิ่งดี</b>',
        formula: '(ผู้ป่วยความดันรายใหม่ที่มาจากกลุ่มเสี่ยง ÷ กลุ่มเสี่ยงความดันปีก่อน) × 100',
        num: 'กลุ่มเสี่ยงที่ได้รับวินิจฉัย I10–I15 <b>ครั้งแรก</b> ในปีงบนี้',
        den: 'ผู้ที่ในปีงบก่อนมีความดัน <b>120–139 / 80–89 mmHg</b> และไม่เคยมีค่า ≥ 140/90 ในปีนั้น และยังไม่เคยวินิจฉัย I10–I15',
        source: '<code>opdscreen</code>, <code>ovstdiag</code>',
        note: 'ปีปัจจุบันเป็นค่าสะสมถึงวันล่าสุด',
      } },

    // ===== กลุ่ม 2 ควบคุมโรค =====
    { id: 'dmControl', group: 'control', path: 'control.dmControl', title: 'ผู้ป่วยเบาหวานควบคุมระดับน้ำตาลได้ดี (HbA1c < 7%)', fmt: PCT, numLbl: 'HbA1c < 7%', denLbl: 'ผู้ป่วยที่ตรวจ HbA1c',
      segs: (o) => [['< 7%', o.a1cBands.lt7, 'ok'], ['7–7.9%', o.a1cBands.b7_8, 'warn'], ['8–8.9%', o.a1cBands.b8_9, 'serious'], ['≥ 9%', o.a1cBands.ge9, 'bad']],
      about: {
        def: 'ผู้ป่วยเบาหวานที่ผล HbA1c <b>ครั้งล่าสุดในปีงบ</b> น้อยกว่า 7%',
        formula: '(ผู้ป่วยที่ HbA1c ล่าสุด < 7% ÷ ผู้ป่วยเบาหวานที่ได้ตรวจ HbA1c ในปีงบ) × 100',
        num: 'ผู้ป่วยกลุ่มตัวหารที่ HbA1c ครั้งล่าสุดในปีงบ &lt; 7%',
        den: ACTIVE_DM + ' และมีผล HbA1c ในปีงบ (รายการ lab ที่ชื่อมี “A1c”)',
        source: SRC_DM + ', <code>lab_head</code>/<code>lab_order</code>',
        note: 'ผู้ที่ไม่มี HbA1c แต่มี FPG ≥ 2 ครั้ง แสดงแยกเป็นข้อมูลประกอบ (FPG 2 ครั้งล่าสุดอยู่ในช่วง 80–130 mg/dL = ควบคุมได้) ไม่รวมในตัวชี้วัดหลัก',
      } },
    { id: 'htControl', group: 'control', path: 'control.htControl', title: 'ผู้ป่วยความดันโลหิตสูงควบคุมความดันได้ดี (< 140/90)', fmt: PCT, numLbl: 'ควบคุมได้', denLbl: 'ผู้ป่วยที่วัดความดัน',
      about: {
        def: 'ผู้ป่วยความดันโลหิตสูงที่ความดัน <b>ครั้งล่าสุดในปีงบ</b> น้อยกว่า 140/90 mmHg',
        formula: '(ผู้ป่วยที่ BP ล่าสุด < 140/90 ÷ ผู้ป่วยความดันที่ได้วัดความดันในปีงบ) × 100',
        num: 'ผู้ป่วยกลุ่มตัวหารที่ <code>bps</code> &lt; 140 <b>และ</b> <code>bpd</code> &lt; 90 ในครั้งล่าสุด',
        den: ACTIVE_HT + ' และมีค่าความดันใน <code>opdscreen</code> ในปีงบ',
        source: '<code>clinicmember</code>, <code>opdscreen</code> (bps, bpd)',
        note: 'ถ้าวันเดียวกันวัดหลายครั้ง ใช้ค่าที่บันทึกในหน้าซักประวัติของ visit ล่าสุด',
      } },
    { id: 'remission', group: 'control', path: 'control.remission', title: 'ผู้ป่วยเบาหวานชนิดที่ 2 เข้าสู่ระยะสงบ (Remission)', fmt: PCT, numLbl: 'เข้าสู่ระยะสงบ', denLbl: 'ผู้เข้าร่วมโปรแกรม',
      about: {
        def: 'ผู้ป่วยเบาหวานที่หยุดยาเบาหวานได้และระดับน้ำตาลยังอยู่ในเกณฑ์ (HbA1c &lt; 6.5%) อย่างน้อย 3–6 เดือน จากการปรับเปลี่ยนพฤติกรรมแบบเข้มข้น',
        formula: '(ผู้ป่วยที่เข้าสู่ระยะสงบ ÷ ผู้ป่วยที่เข้าร่วมโปรแกรมปรับเปลี่ยนพฤติกรรมแบบเข้มข้น) × 100',
        num: 'ผู้ป่วยในทะเบียนเบาหวานที่มารับบริการในปีงบ <b>ไม่ได้รับยาเบาหวานเลยใน 6 เดือนล่าสุด</b> (<code>opitemrece</code> รายการยาที่ชื่อเป็นยาเบาหวาน เช่น metformin, glipizide, insulin, SGLT2i, DPP-4i) และ <b>HbA1c ครั้งล่าสุด &lt; 6.5%</b>',
        den: '<b>จำนวนผู้เข้าร่วมโปรแกรม</b> — HOSxP ไม่มีข้อมูลนี้ ต้องกรอกที่เมนู “ตั้งค่าและข้อมูลบันทึกเอง”',
        source: '<code>clinicmember</code>, <code>lab_order</code>, <code>opitemrece</code> + <code>drugitems</code> · ตัวหารบันทึกเอง',
        note: 'ตัวตั้งเป็น <b>ผู้ที่เข้าเกณฑ์ทั้งหมด</b> (อาจรวมผู้ที่ไม่ได้อยู่ในโปรแกรม และผู้ที่รับยาจากที่อื่น) ควรตรวจสอบรายชื่อกับทีมคลินิก',
      } },
    { id: 'a1cCoverage', group: 'control', path: 'control.a1cCoverage', title: 'ผู้ป่วยเบาหวานได้รับการตรวจ HbA1c', fmt: PCT, numLbl: 'ตรวจ HbA1c', denLbl: 'ผู้ป่วยเบาหวาน',
      about: {
        def: 'ความครอบคลุมการตรวจ HbA1c อย่างน้อยปีละ 1 ครั้งในผู้ป่วยเบาหวาน',
        formula: '(ผู้ป่วยเบาหวานที่ตรวจ HbA1c ≥ 1 ครั้งในปีงบ ÷ ผู้ป่วยเบาหวานทั้งหมด) × 100',
        num: 'ผู้ป่วยกลุ่มตัวหารที่มีผล HbA1c ในปีงบ', den: ACTIVE_DM,
        source: SRC_DM + ', <code>lab_order</code>', note: 'ความครอบคลุมต่ำ ทำให้ตัวชี้วัด “ควบคุมได้ดี” ไม่สะท้อนผู้ป่วยทั้งหมด',
      } },

    // ===== กลุ่ม 3 ภาวะแทรกซ้อน =====
    { id: 'cvRisk', group: 'complication', path: 'complication.cvRisk', title: 'ผู้ป่วย DM/HT ได้รับการประเมินโอกาสเสี่ยงหัวใจและหลอดเลือด (Thai CV risk)', fmt: PCT, numLbl: 'ได้รับการประเมิน', denLbl: 'ผู้ป่วยอายุ 35–70 ปี',
      segs: (o) => [['< 10%', o.lt10, 'ok'], ['10–19%', o.b10_19, 'warn'], ['≥ 20%', o.ge20, 'bad'], ['ยังไม่ประเมิน', Math.max(0, o.den - o.num), 'nil']],
      about: {
        def: 'ผู้ป่วยเบาหวาน / ความดันโลหิตสูง อายุ 35–70 ปี ได้รับการประเมิน Thai CV risk score และแบ่งกลุ่มเสี่ยง',
        formula: '(ผู้ได้รับการประเมิน ÷ ผู้ป่วย DM/HT อายุ 35–70 ปี) × 100 · แบ่งกลุ่ม &lt; 10% · 10–19% · ≥ 20%',
        num: 'ผลประเมินที่บันทึกใน HOSxP (<code>opdscreen_cvd.risk_score</code>) ในปีงบ · <b>ถ้ากรอกในเมนูตั้งค่า</b> จะใช้ค่าที่กรอกแทน',
        den: 'ผู้ป่วยในทะเบียน DM หรือ HT ที่มารับบริการในปีงบ อายุ 35–70 ปี ณ 1 ต.ค.',
        source: '<code>opdscreen_cvd</code> + <code>ovst</code> หรือบันทึกเอง',
        note: 'ระบบไม่คำนวณคะแนนเอง เพราะต้องใช้สูตร Thai CV risk ที่ยืนยันจากแหล่งทางการ · ถ้าประเมินในโปรแกรมอื่น (เช่น Thai CV risk calculator / JHCIS) ให้กรอกจำนวนในเมนูตั้งค่า',
      } },
    { id: 'eye', group: 'complication', path: 'complication.eye', title: 'ผู้ป่วยเบาหวานได้รับการตรวจจอประสาทตา', fmt: PCT, numLbl: 'ได้รับการตรวจตา', denLbl: 'ผู้ป่วยเบาหวาน',
      about: {
        def: 'ผู้ป่วยเบาหวานได้รับการตรวจจอประสาทตา (Fundus camera / Retina) อย่างน้อยปีละ 1 ครั้ง',
        formula: '(ผู้ป่วยเบาหวานที่ได้รับการตรวจตา ÷ ผู้ป่วยเบาหวาน) × 100',
        num: 'มีบันทึกคัดกรองตาใน <code>cm_dm_cmbty_screen.do_eye_screen = Y</code> หรือมีรหัส <code>Z13.5</code> (คัดกรองโรคตา) / <code>H36.0</code> (เบาหวานขึ้นจอตา) ใน <code>ovstdiag</code> ในปีงบ',
        den: ACTIVE_DM, source: '<code>cm_dm_cmbty_screen</code>, <code>ovstdiag</code>',
        note: 'ถ้าตรวจตาที่หน่วยอื่นหรือบันทึกนอก HOSxP ให้กรอกจำนวนในเมนูตั้งค่า',
      } },
    { id: 'foot', group: 'complication', path: 'complication.foot', title: 'ผู้ป่วยเบาหวานได้รับการตรวจเท้า', fmt: PCT, numLbl: 'ได้รับการตรวจเท้า', denLbl: 'ผู้ป่วยเบาหวาน',
      about: {
        def: 'ผู้ป่วยเบาหวานได้รับการตรวจเท้าอย่างละเอียด (Monofilament, ชีพจร, แผล) อย่างน้อยปีละ 1 ครั้ง',
        formula: '(ผู้ป่วยเบาหวานที่ได้รับการตรวจเท้า ÷ ผู้ป่วยเบาหวาน) × 100',
        num: 'มีบันทึกคัดกรองเท้าใน <code>cm_dm_cmbty_screen.do_foot_screen = Y</code> ในปีงบ · หรือค่าที่กรอกเองในเมนูตั้งค่า',
        den: ACTIVE_DM, source: '<code>cm_dm_cmbty_screen</code> หรือบันทึกเอง',
        note: 'ปัจจุบันโรงพยาบาลบันทึกการตรวจเท้าในหน้าคัดกรองภาวะแทรกซ้อนของ HOSxP น้อยมาก — ถ้าบันทึกในสมุด/ระบบอื่น ให้กรอกจำนวนในเมนูตั้งค่า',
      } },
    { id: 'ckdScreen', group: 'complication', path: 'complication.ckdScreen', title: 'ผู้ป่วย DM/HT ได้รับการคัดกรองโรคไตเรื้อรัง (eGFR + Urine albumin)', fmt: PCT, numLbl: 'ตรวจครบทั้ง 2 อย่าง', denLbl: 'ผู้ป่วย DM/HT',
      segs: (o) => [['ครบ eGFR + albumin', o.num, 'ok'], ['eGFR อย่างเดียว', o.egfrOnly, 'warn'], ['albumin อย่างเดียว', o.ualbOnly, 'warn'], ['ยังไม่ตรวจ', o.den - o.num - o.egfrOnly - o.ualbOnly, 'nil']],
      about: {
        def: 'ผู้ป่วยเบาหวาน / ความดันโลหิตสูงได้รับการตรวจการทำงานของไต ทั้งค่า eGFR และโปรตีน albumin ในปัสสาวะ ในปีงบ',
        formula: '(ผู้ที่ตรวจทั้ง eGFR และ Urine albumin ÷ ผู้ป่วย DM/HT) × 100',
        num: 'มีผล <b>eGFR</b> (lab ชื่อ eGFR) <b>และ</b> ผล <b>Urine albumin</b> (Microalbumin / UACR / Urine protein (albumin)) ในปีงบ · การ์ดแสดงผู้ที่ตรวจอย่างเดียวแยกให้ด้วย',
        den: 'ผู้ป่วยในทะเบียน DM หรือ HT ที่มารับบริการในปีงบ (นับคนละ 1 ครั้ง)',
        source: '<code>clinicmember</code>, <code>lab_order</code> (รายการ lab ดูได้ที่หมายเหตุด้านล่างการ์ด)',
        note: 'รวมผล Urine protein (albumin) จากการตรวจปัสสาวะทั่วไป (dipstick) ด้วย ถ้าต้องการเฉพาะ UACR ให้ดูรายการ lab',
      } },
    { id: 'ckdSlow', group: 'complication', path: 'complication.ckdSlow', title: 'ผู้ป่วย CKD ระยะ 3–4 ชะลอการลดลงของ eGFR ได้ (< 4 ต่อปี)', fmt: PCT, numLbl: 'ชะลอได้', denLbl: 'ผู้ป่วย CKD 3–4',
      segs: (o) => [['ชะลอได้ (< 4/ปี)', o.num, 'ok'], ['ลดลง ≥ 4/ปี', o.den - o.num, 'bad']],
      about: {
        def: 'ผู้ป่วยโรคไตเรื้อรังระยะ 3–4 ที่อัตราการลดลงของ eGFR น้อยกว่า 4 mL/min/1.73m² ต่อปี',
        formula: '(ผู้ที่ eGFR ลดลง < 4 ต่อปี ÷ ผู้ป่วย CKD ระยะ 3–4 ที่มี eGFR อย่างน้อย 2 ค่า) × 100',
        num: 'อัตราลดลงต่อปี = (eGFR แรก − eGFR ล่าสุด) ÷ จำนวนวันระหว่าง 2 ค่า × 365.25 · ผ่านเมื่อ &lt; 4',
        den: 'ผู้ป่วยในทะเบียน DM / HT / คลินิกไต ที่มารับบริการในปีงบ มี <b>eGFR แรก</b> (ตั้งแต่ 1 ต.ค. ของปีงบก่อน) อยู่ในช่วง <b>15–59</b> (ระยะ 3a, 3b, 4) และมี eGFR ล่าสุดในปีงบนี้ <b>ห่างจากค่าแรก ≥ 180 วัน</b>',
        source: '<code>clinicmember</code>, <code>lab_order</code> (eGFR)',
        note: 'ผู้ที่มี eGFR ห่างกันไม่ถึง 180 วัน แสดงแยกเป็น “ข้อมูลยังไม่พอ” · ใช้ค่าจาก lab ของโรงพยาบาลเท่านั้น',
      } },
    { id: 'acscDm', group: 'complication', path: 'complication.acscDm', title: 'นอนโรงพยาบาลด้วยภาวะแทรกซ้อนเฉียบพลันจากเบาหวาน (ACSC)', fmt: { suffix: '', dp: 2 }, unit: 'ต่อผู้ป่วยเบาหวาน 100 ราย', numLbl: 'ครั้งที่ admit', denLbl: 'ผู้ป่วยเบาหวาน',
      about: {
        def: 'การนอนโรงพยาบาลด้วยภาวะที่ป้องกันได้ถ้าดูแลผู้ป่วยนอกดี (Ambulatory care sensitive conditions) ของเบาหวาน: น้ำตาลต่ำ, DKA / HHS — <b>ยิ่งต่ำยิ่งดี</b>',
        formula: '(จำนวนครั้งที่ admit ÷ ผู้ป่วยเบาหวาน) × 100',
        num: 'ผู้ป่วยใน (<code>ipt.regdate</code> ในปีงบ) ที่โรคหลัก (<code>iptdiag.diagtype = 1</code>) เป็น <b>น้ำตาลต่ำ</b> <code>E16.0–E16.2</code> หรือ <b>DKA / HHS / Coma</b> <code>E10–E14 .0, .1</code>',
        den: ACTIVE_DM, source: '<code>ipt</code>, <code>iptdiag</code>, <code>clinicmember</code>',
        note: 'นับเป็นครั้งของการ admit (คนเดียว admit หลายครั้งนับทุกครั้ง) · นับทุกคน ไม่จำกัดเฉพาะผู้ป่วยในทะเบียน',
      } },
    { id: 'acscHt', group: 'complication', path: 'complication.acscHt', title: 'นอนโรงพยาบาลด้วยภาวะความดันโลหิตสูงวิกฤต (ACSC)', fmt: { suffix: '', dp: 2 }, unit: 'ต่อผู้ป่วยความดัน 100 ราย', numLbl: 'ครั้งที่ admit', denLbl: 'ผู้ป่วยความดัน',
      about: {
        def: 'การนอนโรงพยาบาลด้วยภาวะความดันโลหิตสูงวิกฤต (Hypertensive crisis / urgency / emergency) — <b>ยิ่งต่ำยิ่งดี</b>',
        formula: '(จำนวนครั้งที่ admit ÷ ผู้ป่วยความดันโลหิตสูง) × 100',
        num: 'ผู้ป่วยในที่โรคหลักเป็น <code>I16</code> (Hypertensive crisis) หรือ <code>I67.4</code> (Hypertensive encephalopathy)',
        den: ACTIVE_HT, source: '<code>ipt</code>, <code>iptdiag</code>, <code>clinicmember</code>',
        note: '<code>I16</code> เป็นรหัส ICD-10 ฉบับ 2016 ขึ้นไป ถ้าโรงพยาบาลยังลงรหัสเป็น I10 ภาวะวิกฤตจะไม่ถูกนับ',
      } },
  ];
  const GROUPS = {
    screening: { title: 'การคัดกรองและค้นหาผู้ป่วยรายใหม่', icon: '🔎', desc: 'อายุ ≥ 35 ปี ที่มารับบริการ · FPG / ความดัน · ติดตามผู้สงสัยป่วย · อุบัติการณ์จากกลุ่มเสี่ยง' },
    control: { title: 'การควบคุมโรคและโรคเข้าสู่ระยะสงบ', icon: '🎯', desc: 'HbA1c / ความดันครั้งล่าสุดในปีงบ · Remission · ความครอบคลุม HbA1c' },
    complication: { title: 'ภาวะแทรกซ้อนและโรคไตเรื้อรัง', icon: '🫀', desc: 'CV risk · ตา · เท้า · คัดกรองไต · ชะลอไตเสื่อม · ACSC' },
  };
  const getPath = (o, p) => p.split('.').reduce((a, k) => (a ? a[k] : undefined), o);
  const fmtVal = (v, f) => (v === null || v === undefined || Number.isNaN(v) ? '–'
    : Number(v).toLocaleString('th-TH', { minimumFractionDigits: f.dp, maximumFractionDigits: f.dp }) + (f.suffix || ''));
  function status(id, v, T) {
    const t = T && T[id];
    if (v === null || v === undefined) return { cls: 'na', text: 'ไม่มีข้อมูล' };
    if (!t || t.value === null || t.value === undefined) return { cls: 'none', text: 'ยังไม่ตั้งเป้าหมาย' };
    const ok = t.dir === 'gt' ? v >= t.value : v <= t.value;
    return { cls: ok ? 'ok' : 'bad', text: `${ok ? '✔ ผ่าน' : '⚠ ไม่ผ่าน'} (เป้า ${t.dir === 'gt' ? '≥' : '≤'} ${t.value}${t.unit === '%' ? '%' : ' ' + (t.unit || '')})` };
  }
  const targetText = (id, T) => {
    const t = T && T[id];
    if (!t) return '';
    return t.value === null || t.value === undefined ? 'ยังไม่ตั้งเป้าหมาย' : `${t.dir === 'gt' ? '≥' : '≤'} ${t.value} ${t.unit || ''}`;
  };

  // ---------- About ----------
  const modal = $('aboutModal');
  function aboutHtml(k) {
    const a = k.about;
    return `<div class="ipd-about"><h4>${esc(k.title)}</h4>
      <table class="about-table"><tbody>
        <tr><td>ความหมาย</td><td>${a.def}</td></tr>
        <tr><td>สูตรคำนวณ</td><td><b>${a.formula}</b></td></tr>
        <tr><td>ตัวตั้ง</td><td>${a.num}</td></tr>
        <tr><td>ตัวหาร</td><td>${a.den}</td></tr>
        <tr><td>แหล่งข้อมูล</td><td>${a.source}</td></tr>
        <tr><td>ค่าเป้าหมาย</td><td>${esc(targetText(k.id, last && last.targets)) || '–'} <small class="muted">(แก้ได้ที่เมนู “ตั้งค่าและข้อมูลบันทึกเอง”)</small></td></tr>
        ${a.note ? `<tr><td>หมายเหตุ</td><td>${a.note}</td></tr>` : ''}
      </tbody></table></div>`;
  }
  const commonAbout = () => {
    const c = last && last.clinics, L = last && last.labs;
    const labLine = (k, t) => (L && L[k] && L[k].length ? `<li><b>${t}</b>: ${L[k].map(esc).join(', ')}</li>` : '');
    return `<div class="ipd-about"><h4>เงื่อนไขร่วมของทุกตัวชี้วัด</h4><ul>
    <li><b>ปีงบประมาณ</b> = 1 ต.ค. ถึง 30 ก.ย. (ปีงบ 2570 = 1 ต.ค. 2569 – 30 ก.ย. 2570) · ปีปัจจุบันนับถึงวันนี้ (ค่าสะสม)</li>
    <li><b>นับเป็นคน</b> โดยใช้ <b>เลขบัตรประชาชน (CID)</b> เป็นตัวตน (ไม่มี CID ใช้ HN) — คนเดียวมีหลาย HN นับครั้งเดียว</li>
    <li><b>ตัดออก</b>: เสียชีวิตก่อน 1 ต.ค. (<code>patient.death</code>, <code>deathday</code>) · สถานะในทะเบียน “ตาย” หรือ “ออกจากพื้นที่” · จำหน่ายจากทะเบียนก่อนเริ่มปีงบ</li>
    <li><b>ผู้ป่วยในทะเบียน</b> = <code>clinicmember</code> ของคลินิก ${c ? `เบาหวาน <b>${esc(c.names.dm || c.dm || '-')}</b> · ความดัน <b>${esc(c.names.ht || c.ht || '-')}</b> · ไต <b>${esc(c.names.ckd || c.ckd || '-')}</b>` : 'DM / HT / ไต'} ที่ <b>มารับบริการในปีงบ ≥ 1 ครั้ง</b> (ผู้ป่วยที่ไม่มาเลยทั้งปีไม่นับ เพราะไม่มีโอกาสได้ตรวจ)</li>
    <li><b>ค่าล่าสุด</b> = ผลครั้งสุดท้ายในปีงบ · <b>ค่าฐาน</b> (baseline) = ผลแรกตั้งแต่ปีงบก่อน</li>
    <li><b>รายการ lab ที่ใช้</b> (หาจากชื่อรายการ <code>lab_items</code>):<ul>${labLine('a1c', 'HbA1c')}${labLine('fbs', 'FBS / FPG')}${labLine('egfr', 'eGFR')}${labLine('ualb', 'Urine albumin')}</ul></li>
    <li>แถบสีในการ์ด = สัดส่วนแต่ละกลุ่ม · ชี้ที่แถบเพื่อดูจำนวน</li></ul></div>`;
  };
  function openAbout(list, title) {
    $('aboutTitle').textContent = 'ℹ About · ' + title;
    $('aboutBody').innerHTML = commonAbout() + list.map(aboutHtml).join('');
    modal.classList.add('show'); modal.setAttribute('aria-hidden', 'false');
  }
  const closeAbout = () => { modal.classList.remove('show'); modal.setAttribute('aria-hidden', 'true'); };
  modal.addEventListener('click', (e) => { if (e.target === modal || e.target.closest('[data-close]')) closeAbout(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeAbout(); });
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-about]');
    if (!b) return;
    const k = KPIS.find((x) => x.id === b.dataset.about);
    if (k) openAbout([k], k.title);
  });
  $('btnAboutAll').onclick = () => {
    if (view === 'follow') return openAbout(KPIS.filter((k) => k.id === 'dmFollow' || k.id === 'htFollow'), 'รายชื่อสงสัยป่วยรอติดตาม');
    if (view === 'settings') return openAbout(KPIS.filter((k) => ['remission', 'cvRisk', 'eye', 'foot'].includes(k.id)), 'ข้อมูลที่บันทึกเอง');
    const list = view === 'overview' ? KPIS : KPIS.filter((k) => k.group === view);
    openAbout(list, TITLES[view]);
  };

  // ---------- การ์ดตัวชี้วัด ----------
  function segBar(k, o) {
    if (!k.segs) return '';
    const segs = k.segs(o).filter((s) => s[1] > 0);
    const tot = segs.reduce((a, s) => a + s[1], 0);
    if (!tot) return '';
    return `<div class="segbar">${segs.map((s) => `<i class="sg-${s[2]}" style="flex:${s[1]}" data-tip="${esc(`<b>${s[0]}</b>${num(s[1])} ราย (${((s[1] / tot) * 100).toFixed(1)}%)`)}"></i>`).join('')}</div>
      <div class="seglegend">${k.segs(o).map((s) => `<span><i class="sg-${s[2]}"></i>${esc(s[0])} <b>${num(s[1])}</b></span>`).join('')}</div>`;
  }
  function extraLines(k, o) {
    const src = o.source === 'manual' ? `<div class="kx manual">✍ ใช้ค่าที่บันทึกเอง · จาก HOSxP ${num(o.hosxpNum)} ราย</div>` : '';
    if (k.id === 'dmControl') {
      const f = o.fbsOnly;
      return `<div class="kx">ไม่มี HbA1c แต่มี FPG ≥ 2 ครั้ง: ${num(f.den)} ราย · FPG 2 ครั้งล่าสุด 80–130 = ${num(f.num)} ราย (${fmtVal(f.value, { dp: 1, suffix: '%' })})</div>`;
    }
    if (k.id === 'remission') {
      return `<div class="kx">เข้าเกณฑ์จาก HOSxP <b>${num(o.num)}</b> ราย (ไม่มียาเบาหวาน 6 เดือน + HbA1c ล่าสุด &lt; 6.5%) จากผู้ป่วยที่ตรวจ HbA1c ${num(o.candidates)} ราย${o.den ? '' : '<br><a href="#settings">กรอกจำนวนผู้เข้าร่วมโปรแกรม</a> เพื่อคำนวณอัตรา'}</div>`;
    }
    if (k.id === 'cvRisk') return (o.source === 'hosxp' && !o.num ? '<div class="kx">HOSxP ยังไม่มีผลประเมินในปีงบนี้ (<code>opdscreen_cvd</code>) · <a href="#settings">กรอกจำนวนเอง</a></div>' : '') + src;
    if (k.id === 'eye' || k.id === 'foot') return src || (k.id === 'foot' && o.num < 10 ? '<div class="kx">HOSxP มีบันทึกการตรวจเท้าน้อยมาก · <a href="#settings">กรอกจำนวนเอง</a></div>' : '');
    if (k.id === 'ckdSlow') return `<div class="kx">eGFR แรก: ระยะ 3a (45–59) ${num(o.stage3a)} · 3b (30–44) ${num(o.stage3b)} · 4 (15–29) ${num(o.stage4)} ราย · ข้อมูลยังไม่พอ (ห่าง &lt; 180 วัน) ${num(o.insufficient)} ราย</div>`;
    if (k.id === 'acscDm') return `<div class="kx">น้ำตาลต่ำ ${num(o.hypo)} ครั้ง · DKA / HHS / Coma ${num(o.dka)} ครั้ง</div>`;
    if (k.id === 'dmFollow' || k.id === 'htFollow') return `<div class="kx"><a href="#follow" data-follow="${k.id === 'dmFollow' ? 'dm' : 'ht'}">ดูรายชื่อผู้ที่ยังไม่ได้ติดตาม (${num(o.none)} ราย) →</a></div>`;
    return '';
  }
  function card(k) {
    const o = getPath(last, k.path);
    const st = status(k.id, o.value, last.targets);
    const den = o.den === null || o.den === undefined ? '–' : num(o.den);
    return `<div class="kcard st-${st.cls}">
      <div class="kc-head"><div><div class="kc-sub">${esc(GROUPS[k.group].title)}</div><h3>${esc(k.title)}</h3></div>
        <button type="button" class="kc-about" data-about="${k.id}" title="คิดจากอะไร">ℹ</button></div>
      <div class="kc-val"><b>${fmtVal(o.value, k.fmt)}</b>${k.unit ? `<small>${esc(k.unit)}</small>` : ''}</div>
      <div class="kc-nd">${esc(k.numLbl)} <b>${num(o.num)}</b> · ${esc(k.denLbl)} <b>${den}</b></div>
      <div class="kc-status ${st.cls}">${esc(k.id === 'remission' && !o.den ? 'ยังไม่ได้กรอกจำนวนผู้เข้าร่วมโปรแกรม' : st.text)}</div>
      ${segBar(k, o)}
      ${extraLines(k, o)}
    </div>`;
  }

  // ---------- views ----------
  const TITLES = { overview: 'ภาพรวมตัวชี้วัด', screening: 'คัดกรองและค้นหาผู้ป่วยรายใหม่', control: 'ควบคุมโรคและโรคสงบ', complication: 'ภาวะแทรกซ้อนและโรคไตเรื้อรัง', follow: 'รายชื่อสงสัยป่วยรอติดตาม', settings: 'ตั้งค่าและข้อมูลบันทึกเอง' };
  let view = 'overview';
  const links = [...document.querySelectorAll('.menu a[data-view]')];
  function route() {
    const h = location.hash.slice(1);
    view = TITLES[h] ? h : 'overview';
    links.forEach((a) => a.classList.toggle('active', a.dataset.view === view));
    Object.keys(TITLES).forEach((v) => $('view-' + v).classList.toggle('hidden', v !== view));
    $('pageTitle').textContent = TITLES[view];
    document.title = TITLES[view] + ' · NCD ปี 70';
    $('btnAboutAll').textContent = view === 'settings' ? 'ℹ About · ข้อมูลที่บันทึกเอง' : 'ℹ About · หัวข้อนี้คิดจากอะไร';
    if (view === 'settings') loadSettings();
    if (!last || stale) load(); else if (view === 'follow') drawFollow();
  }
  window.addEventListener('hashchange', route);
  function subLine() {
    const range = last && last.lastDay ? `${thDate(last.start)} – ${thDate(last.lastDay)}` : '';
    $('pageSub').textContent = [hospName, `ปีงบประมาณ ${$('fy').value}`, range].filter(Boolean).join(' · ');
  }

  // ---------- โหลดข้อมูล ----------
  let last = null, stale = true, seq = 0;
  async function load(refresh) {
    const my = ++seq;
    alertEl.className = 'alert';
    const sec = $('view-' + view);
    sec.classList.add('loading');
    $('scopeNote').innerHTML = '<span class="muted">กำลังประมวลผลข้อมูลทั้งปีงบ อาจใช้เวลาหลายวินาที…</span>';
    try {
      const d = await API.data('ncd_kpi', { fy: $('fy').value, refresh: !!refresh });
      if (my !== seq) return;
      last = d; stale = false;
      subLine();
      render();
    } catch (e) {
      if (my === seq) { API.showAlert(alertEl, e.message, false); $('scopeNote').textContent = ''; }
    } finally {
      if (my === seq) sec.classList.remove('loading');
    }
  }
  function render() {
    if (!last) return;
    if (last.notStarted) {
      ['gridScreening', 'gridControl', 'gridComplication', 'ovGroups'].forEach((id) => { $(id).innerHTML = '<div class="card empty">ปีงบประมาณนี้ยังไม่เริ่ม</div>'; });
      $('ovCounts').innerHTML = ''; $('scopeNote').textContent = '';
      return;
    }
    const c = last.counts;
    $('scopeNote').innerHTML = `ผู้ป่วยในทะเบียนที่มารับบริการในปีงบ: เบาหวาน <b>${num(c.activeDm)}</b> · ความดัน <b>${num(c.activeHt)}</b> · ไต <b>${num(c.activeCkd)}</b> ราย`;
    $('ovCounts').innerHTML = [
      ['ผู้มารับบริการ OPD', num(c.visited) + ' คน', `อายุ ≥ 35 ปี ${num(c.pop35)} คน`],
      ['ผู้ป่วยเบาหวาน', num(c.activeDm) + ' คน', `ในทะเบียน ${num(c.regDm)} · มารับบริการในปีงบ`],
      ['ผู้ป่วยความดันโลหิตสูง', num(c.activeHt) + ' คน', `ในทะเบียน ${num(c.regHt)} · มารับบริการในปีงบ`],
      ['ผู้ป่วย DM และ/หรือ HT', num(c.activeDmHt) + ' คน', `ตัดออก (ตาย/ย้าย/จำหน่าย) ${num(c.regExcluded)} รายการ`],
    ].map((k, i) => `<div class="kpi${i === 0 ? ' accent' : ''}"><div class="k-label">${k[0]}</div><div class="k-value">${k[1]}</div><div class="k-note">${k[2]}</div></div>`).join('');
    $('ovGroups').innerHTML = Object.entries(GROUPS).map(([g, G]) => `<div class="card ov-group">
      <div class="ov-head"><div><div class="card-title">${G.icon} ${esc(G.title)}</div><div class="card-sub">${esc(G.desc)}</div></div>
        <a class="btn btn-light btn-sm" href="#${g}">ดูรายละเอียด →</a></div>
      <div class="ov-tiles">${KPIS.filter((k) => k.group === g).map((k) => {
        const o = getPath(last, k.path), st = status(k.id, o.value, last.targets);
        return `<div class="ov-tile st-${st.cls}"><div class="ov-t">${esc(k.title)} <button type="button" class="kc-about sm" data-about="${k.id}" title="คิดจากอะไร">ℹ</button></div>
          <div class="ov-v">${fmtVal(o.value, k.fmt)} <small>${esc(k.unit || '')}</small></div>
          <div class="kc-status ${st.cls}">${esc(k.id === 'remission' && !o.den ? 'ยังไม่ได้กรอกจำนวนผู้เข้าร่วมโปรแกรม' : st.text)}</div></div>`;
      }).join('')}</div></div>`).join('');
    $('gridScreening').innerHTML = KPIS.filter((k) => k.group === 'screening').map(card).join('');
    $('gridControl').innerHTML = KPIS.filter((k) => k.group === 'control').map(card).join('');
    $('gridComplication').innerHTML = KPIS.filter((k) => k.group === 'complication').map(card).join('');
    if (view === 'follow') drawFollow();
  }

  // ---------- รายชื่อสงสัยป่วย ----------
  const ST_TXT = { dx: ['วินิจฉัยแล้ว', 'ok'], retest: ['ตรวจซ้ำแล้ว ยังไม่วินิจฉัย', 'warn'], none: ['ยังไม่ได้ติดตาม', 'bad'] };
  let fKind = 'dm', fStatus = 'none';
  function tabs(id, attr, val) { document.querySelectorAll(`#${id} button`).forEach((b) => b.classList.toggle('on', b.dataset[attr] === val)); }
  $('followKind').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; fKind = b.dataset.k; tabs('followKind', 'k', fKind); drawFollow(); });
  $('followStatus').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; fStatus = b.dataset.s; tabs('followStatus', 's', fStatus); drawFollow(); });
  $('followSearch').addEventListener('input', () => drawFollow());
  document.addEventListener('click', (e) => { const a = e.target.closest('[data-follow]'); if (!a) return; fKind = a.dataset.follow; fStatus = 'none'; tabs('followKind', 'k', fKind); tabs('followStatus', 's', fStatus); });
  function drawFollow() {
    if (!last || last.notStarted) { $('followBody').innerHTML = '<tr><td colspan="8" class="empty">ไม่มีข้อมูล</td></tr>'; return; }
    const o = last.screening[fKind === 'dm' ? 'dmFollow' : 'htFollow'];
    const q = $('followSearch').value.trim().toLowerCase();
    const rows = o.rows.filter((r) => (!fStatus || r.status === fStatus) && (!q || String(r.hn).includes(q) || String(r.name || '').toLowerCase().includes(q)));
    $('followSub').innerHTML = `${fKind === 'dm' ? 'ผู้ที่คัดกรองพบ FPG ≥ 126 mg/dL' : 'ผู้ที่คัดกรองพบความดัน ≥ 140/90 mmHg'} ในปีงบ (ยังไม่เป็นผู้ป่วยมาก่อน) ทั้งหมด <b>${num(o.den)}</b> ราย · วินิจฉัยแล้ว ${num(o.dx)} · ตรวจซ้ำแล้ว ${num(o.retest)} · <b class="bad-t">ยังไม่ได้ติดตาม ${num(o.none)}</b>${o.den > o.rows.length ? ` · แสดง ${num(o.rows.length)} รายแรก (เรียงผู้ที่ยังไม่ได้ติดตามก่อน)` : ''}`;
    $('followBody').innerHTML = rows.length ? rows.map((r, i) => `<tr><td class="c">${i + 1}</td><td>${esc(r.hn)}</td><td class="nm">${esc(r.name)}</td><td>${thDate(r.d)}</td>
      <td class="num"><b>${esc(r.value)}</b></td><td><span class="st-pill ${ST_TXT[r.status][1]}">${ST_TXT[r.status][0]}</span></td><td>${r.dxDate ? thDate(r.dxDate) : '–'}</td><td class="num">${num(r.retests)}</td></tr>`).join('')
      : '<tr><td colspan="8" class="empty">ไม่มีรายชื่อ</td></tr>';
  }

  // ---------- ตั้งค่า ----------
  const MANUAL = [
    { g: 'โรคเบาหวานระยะสงบ', items: [['remission_den', 'จำนวนผู้เข้าร่วมโปรแกรมปรับเปลี่ยนพฤติกรรมแบบเข้มข้น (คน)']] },
    { g: 'Thai CV risk (ผู้ป่วย DM/HT อายุ 35–70 ปี)', items: [['cv_assessed', 'ได้รับการประเมินทั้งหมด (คน)'], ['cv_lt10', 'เสี่ยง < 10% (คน)'], ['cv_10_19', 'เสี่ยง 10–19% (คน)'], ['cv_ge20', 'เสี่ยง ≥ 20% (คน)']] },
    { g: 'การตรวจภาวะแทรกซ้อนในผู้ป่วยเบาหวาน', items: [['eye_done', 'ได้รับการตรวจจอประสาทตา (คน)'], ['foot_done', 'ได้รับการตรวจเท้า (คน)']] },
  ];
  $('manualForm').innerHTML = MANUAL.map((G) => `<fieldset><legend>${G.g}</legend><div class="ef-grid">${G.items.map(([f, l]) =>
    `<label class="ef"><span>${l}</span><input type="number" min="0" step="1" inputmode="numeric" name="${f}" placeholder="ใช้ค่าจาก HOSxP"></label>`).join('')}</div></fieldset>`).join('');
  async function loadSettings() {
    try {
      const d = await API.data('ncd_settings_get', { fy: $('fy').value });
      const opts = (sel) => `<option value="">— ไม่ใช้ —</option>` + d.clinicList.map((c) => `<option value="${esc(c.clinic)}"${c.clinic === sel ? ' selected' : ''}>${esc(c.name)}</option>`).join('');
      $('clinicGrid').innerHTML = [['dm', 'คลินิกเบาหวาน'], ['ht', 'คลินิกความดันโลหิตสูง'], ['ckd', 'คลินิกโรคไต (ใช้ในตัวชี้วัดชะลอไตเสื่อม)']].map(([k, l]) =>
        `<label class="ef"><span>${l}</span><select data-clinic="${k}">${opts(d.clinics[k])}</select></label>`).join('');
      $('manualForm').querySelectorAll('input').forEach((i) => { i.value = d.manual[i.name] ?? ''; });
      $('targetGrid').innerHTML = KPIS.map((k) => {
        const t = d.targets[k.id];
        if (!t) return '';
        return `<label class="tg"><span class="tg-name">${esc(k.title)}</span><span class="tg-ctl"><span>${t.dir === 'gt' ? '≥' : '≤'}</span><input type="number" step="any" data-k="${k.id}" value="${t.value ?? ''}" placeholder="ไม่ตั้ง"><small>${esc(t.unit || '')}</small></span></label>`;
      }).join('');
      $('settingsMsg').textContent = `ข้อมูลบันทึกเองของปีงบ ${$('fy').value}`;
    } catch (e) { API.showAlert(alertEl, e.message, false); }
  }
  $('btnSaveSettings').onclick = async () => {
    const clinics = {}, manual = {}, targets = {};
    document.querySelectorAll('[data-clinic]').forEach((s) => { clinics[s.dataset.clinic] = s.value; });
    for (const i of $('manualForm').querySelectorAll('input')) {
      const v = i.value.trim();
      if (v !== '' && (!Number.isFinite(Number(v)) || Number(v) < 0)) { i.focus(); return API.showAlert(alertEl, 'กรุณากรอกตัวเลขที่ไม่ติดลบ', false); }
      manual[i.name] = v;
    }
    $('targetGrid').querySelectorAll('input').forEach((i) => { targets[i.dataset.k] = { value: i.value.trim() }; });
    try {
      await API.busy($('btnSaveSettings'), () => API.data('ncd_settings_save', { fy: $('fy').value, clinics, manual, targets }));
      stale = true;
      $('settingsMsg').textContent = 'บันทึกแล้ว ✔ — ตัวชี้วัดจะคำนวณใหม่';
      load();
    } catch (e) { API.showAlert(alertEl, e.message, false); }
  };

  // ---------- ตัวกรอง ----------
  $('fy').addEventListener('change', () => { stale = true; subLine(); if (view === 'settings') loadSettings(); load(); });
  $('btnLoad').onclick = () => { stale = true; load(true); };
  route();
})();
