// IPD ปี 70 — ตัวชี้วัดงานผู้ป่วยใน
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
  const TH_M = ['ต.ค.', 'พ.ย.', 'ธ.ค.', 'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.'];
  const TH_MONTH_FULL = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
  const now = new Date();
  const curFY = (now.getMonth() >= 9 ? now.getFullYear() + 1 : now.getFullYear()) + 543;
  for (let y = curFY; y >= 2566; y--) $('fy').insertAdjacentHTML('beforeend', `<option value="${y}">${y}${y === curFY ? ' (ปัจจุบัน)' : ''}</option>`);
  $('fy').value = String(curFY >= 2570 ? 2570 : curFY); // หน้า IPD ปี 70 เริ่มที่ปีงบ 2570
  const thDate = (s) => { const [y, m, d] = s.split('-').map(Number); return `${d} ${['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'][m - 1]} ${y + 543}`; };
  const monthLabel = (key) => { const [y, m] = key.split('-').map(Number); return `${TH_MONTH_FULL[m - 1]} ${y + 543}`; };

  // ---------- นิยามตัวชี้วัด + About ----------
  const PCT = { suffix: '%', dp: 2 }, PER1000 = { suffix: '', dp: 2 };
  const KPIS = [
    // ===== กลุ่ม 1 กระทรวง =====
    { id: 'rta', group: 'moph', path: 'moph.rta', title: 'ผู้ป่วยในจากอุบัติเหตุทางถนน (บาดเจ็บ + เสียชีวิต)', fmt: { suffix: '%', dp: 1, sign: true },
      numLbl: 'ปีนี้', denLbl: 'ปีฐาน (ช่วงเดียวกัน)', valueNote: 'การเปลี่ยนแปลงเทียบปีฐาน',
      about: {
        def: 'อัตราการเสียชีวิตและบาดเจ็บของผู้ป่วยใน (IPD) จากอุบัติเหตุทางถนนทุกกลุ่มวัย <b>ลดลง</b> เมื่อเทียบกับปีฐาน',
        formula: '((จำนวนปีนี้ − จำนวนปีฐาน) ÷ จำนวนปีฐาน) × 100 · <b>ติดลบ = ลดลง (ผ่าน)</b>',
        num: 'ผู้ป่วยในที่จำหน่ายในปีงบนี้ (ตั้งแต่ 1 ต.ค. ถึงวันล่าสุดที่มีข้อมูล) ที่มีรหัสโรค <code>V01–V89</code> ในการวินิจฉัยใดก็ได้',
        den: 'ผู้ป่วยในกลุ่มเดียวกันใน <b>ช่วงวันเดียวกันของปีงบก่อนหน้า</b> (ปีฐาน) เพื่อเทียบได้ยุติธรรมระหว่างปี',
        source: '<code>ipt</code> (an, dchdate, dchstts, dchtype) + <code>iptdiag.icd10</code> ทุก diagtype (ส่วนใหญ่อยู่ใน diagtype 5 = สาเหตุภายนอก)',
        note: 'แสดงจำนวนผู้เสียชีวิตแยกด้วย · ตามนิยามกองป้องกันการบาดเจ็บอาจใช้ฐานข้อมูล IS ร่วมด้วย / เทียบต่อแสนประชากร ซึ่งระบบนี้ไม่มีข้อมูลประชากร',
      } },
    { id: 'stroke', group: 'moph', path: 'moph.stroke', title: 'อัตราตายผู้ป่วยโรคหลอดเลือดสมอง (Stroke)', fmt: PCT, numLbl: 'เสียชีวิต', denLbl: 'ผู้ป่วย Stroke',
      about: {
        def: 'อัตราตายในโรงพยาบาลของผู้ป่วยในที่วินิจฉัยหลักเป็นโรคหลอดเลือดสมอง',
        formula: '(จำนวนผู้ป่วย Stroke ที่เสียชีวิต ÷ จำนวนผู้ป่วย Stroke ทั้งหมด) × 100',
        num: 'ผู้ป่วยในที่โรคหลัก (<code>iptdiag.diagtype = 1</code>) เป็น <code>I60–I64</code> และจำหน่ายแบบ <b>เสียชีวิต</b> (<code>ipt.dchstts</code> 08, 09 หรือ <code>ipt.dchtype</code> 08, 09)',
        den: 'ผู้ป่วยในที่โรคหลักเป็น <code>I60–I64</code> และจำหน่ายในช่วงเวลาเดียวกัน',
        source: '<code>ipt</code> + <code>iptdiag</code> (diagtype 1)',
        note: 'แยกวิเคราะห์: <b>เลือดออก</b> I60–I62 · <b>ขาดเลือด</b> I63 (ใช้ดูคุณภาพการให้ยา rt-PA) · ไม่ระบุ I64',
      } },
    { id: 'stemi', group: 'moph', path: 'moph.stemi', title: 'อัตราตายผู้ป่วยกล้ามเนื้อหัวใจตายเฉียบพลันชนิด STEMI', fmt: PCT, numLbl: 'เสียชีวิต', denLbl: 'ผู้ป่วย STEMI',
      about: {
        def: 'อัตราตายในโรงพยาบาลของผู้ป่วยในที่วินิจฉัยหลักเป็น STEMI',
        formula: '(จำนวนผู้ป่วย STEMI ที่เสียชีวิต ÷ จำนวนผู้ป่วย STEMI ทั้งหมด) × 100',
        num: 'ผู้ป่วยในที่โรคหลักเป็น <code>I21.0–I21.3</code> (<code>I210–I213</code>) และจำหน่ายแบบเสียชีวิต',
        den: 'ผู้ป่วยในที่โรคหลักเป็น <code>I21.0–I21.3</code> ที่จำหน่ายในช่วงเวลาเดียวกัน (รวมผู้ป่วยที่ admit ทุกตึก)',
        source: '<code>ipt</code> + <code>iptdiag</code> (diagtype 1)',
        note: 'ผู้ป่วยที่ส่งต่อ (refer) ไปรักษาที่อื่น นับในตัวหารแต่ไม่นับเป็นเสียชีวิต',
      } },
    { id: 'neonatal', group: 'moph', path: 'moph.neonatal', title: 'อัตราตายทารกแรกเกิดอายุ ≤ 28 วัน', fmt: PER1000, unit: 'ต่อ 1,000 เกิดมีชีพ', numLbl: 'ทารกเสียชีวิต', denLbl: 'เกิดมีชีพ',
      about: {
        def: 'อัตราตายของทารกแรกเกิดมีชีพที่อายุไม่เกิน 28 วัน ต่อการเกิดมีชีพ 1,000 ราย',
        formula: '(จำนวนทารกอายุ 0–28 วันที่เสียชีวิต ÷ จำนวนเกิดมีชีพ) × 1,000',
        num: 'ผู้ป่วยในที่จำหน่ายแบบเสียชีวิต และ <b>วันจำหน่าย − วันเกิด (<code>patient.birthday</code>) ≤ 28 วัน</b>',
        den: 'เกิดมีชีพในโรงพยาบาลตามวันเกิดในปีงบ: <code>ipt_newborn.born_date</code> (ไม่นับ dead = Y) · ถ้าไม่มีข้อมูล ใช้ <code>ipt_labour_infant.birth_date</code> (ไม่นับ 08 Dead Still Birth)',
        source: '<code>ipt</code>, <code>patient</code>, <code>ipt_newborn</code> / <code>ipt_labour_infant</code>',
        note: 'ควรตรวจสอบกับข้อมูลตึกหลังคลอด NICU และ SNB · ทารกที่เกิดนอกโรงพยาบาลแล้วมานอนจะนับในตัวตั้ง แต่ไม่อยู่ในตัวหาร',
      } },
    { id: 'sepsis', group: 'moph', path: 'moph.sepsis', title: 'อัตราตายผู้ป่วยติดเชื้อในกระแสเลือดแบบรุนแรง (Community-acquired)', fmt: PCT, numLbl: 'เสียชีวิต', denLbl: 'ผู้ป่วย Sepsis',
      about: {
        def: 'อัตราตายของผู้ป่วย Severe sepsis / Septic shock ที่ติดเชื้อจากชุมชน',
        formula: '(จำนวนผู้ป่วยที่เสียชีวิต ÷ จำนวนผู้ป่วย Severe sepsis / Septic shock ชนิด community-acquired) × 100',
        num: 'ผู้ป่วยกลุ่มตัวหารที่จำหน่ายแบบเสียชีวิต',
        den: 'ผู้ป่วยในที่มีรหัส <code>R65.1</code> หรือ <code>R57.2</code> เป็น <b>โรคหลัก (diagtype 1) หรือโรคร่วม (diagtype 2)</b> = มีตั้งแต่แรกรับ',
        source: '<code>ipt</code> + <code>iptdiag</code>',
        note: 'ตัด Hospital-acquired ออก โดย <b>ไม่นับรหัสที่ลงเป็นภาวะแทรกซ้อน (diagtype 3)</b> — HOSxP ไม่มีเวลาวินิจฉัยที่ใช้ตัดสิน “ภายใน 48 ชม. หลัง admit” ได้โดยตรง',
      } },

    // ===== กลุ่ม 2 คุณภาพ/ความปลอดภัย (บันทึกเอง) =====
    { id: 'vap', group: 'quality', path: 'quality.vap', title: 'ปอดอักเสบจากการใช้เครื่องช่วยหายใจ (VAP)', fmt: PER1000, unit: 'ต่อ 1,000 วันใช้เครื่อง', numLbl: 'VAP (ครั้ง)', denLbl: 'Ventilator days', sub: 'การติดเชื้อในโรงพยาบาล',
      about: { def: 'อัตราการเกิดปอดอักเสบที่สัมพันธ์กับการใช้เครื่องช่วยหายใจ', formula: '(จำนวนครั้งที่เกิด VAP ÷ จำนวนวันใส่เครื่องช่วยหายใจ) × 1,000',
        num: 'ช่อง “VAP (ครั้ง)” ในหน้าบันทึกข้อมูลรายเดือน', den: 'ช่อง “วันใส่เครื่องช่วยหายใจ (Ventilator days)”', source: 'บันทึกเองรายเดือนต่อหอผู้ป่วย (HOSxP ไม่มีข้อมูลนี้)', note: 'รวมเฉพาะหอ/เดือนที่มีการบันทึก' } },
    { id: 'cauti', group: 'quality', path: 'quality.cauti', title: 'ติดเชื้อทางเดินปัสสาวะจากการคาสายสวน (CAUTI)', fmt: PER1000, unit: 'ต่อ 1,000 วันคาสาย', numLbl: 'CAUTI (ครั้ง)', denLbl: 'Catheter days', sub: 'การติดเชื้อในโรงพยาบาล',
      about: { def: 'อัตราการติดเชื้อในระบบทางเดินปัสสาวะที่สัมพันธ์กับการคาสายสวนปัสสาวะ', formula: '(จำนวนครั้งที่เกิด CAUTI ÷ จำนวนวันคาสายสวนปัสสาวะ) × 1,000',
        num: 'ช่อง “CAUTI (ครั้ง)”', den: 'ช่อง “วันคาสายสวนปัสสาวะ (Catheter days)”', source: 'บันทึกเองรายเดือนต่อหอผู้ป่วย', note: 'รวมเฉพาะหอ/เดือนที่มีการบันทึก' } },
    { id: 'clabsi', group: 'quality', path: 'quality.clabsi', title: 'ติดเชื้อในกระแสเลือดจากสายสวนหลอดเลือดส่วนกลาง (CLABSI)', fmt: PER1000, unit: 'ต่อ 1,000 วันคาสาย', numLbl: 'CLABSI (ครั้ง)', denLbl: 'Central line days', sub: 'การติดเชื้อในโรงพยาบาล',
      about: { def: 'อัตราการติดเชื้อในกระแสเลือดที่สัมพันธ์กับการใส่สายสวนหลอดเลือดส่วนกลาง', formula: '(จำนวนครั้งที่เกิด CLABSI ÷ จำนวนวันคาสายสวนหลอดเลือดส่วนกลาง) × 1,000',
        num: 'ช่อง “CLABSI (ครั้ง)”', den: 'ช่อง “วันคาสายสวนหลอดเลือดส่วนกลาง (Central line days)”', source: 'บันทึกเองรายเดือนต่อหอผู้ป่วย', note: 'รวมเฉพาะหอ/เดือนที่มีการบันทึก' } },
    { id: 'ssi', group: 'quality', path: 'quality.ssi', title: 'ติดเชื้อที่ตำแหน่งผ่าตัด (SSI)', fmt: PCT, numLbl: 'SSI (ราย)', denLbl: 'ผู้ป่วยผ่าตัด', sub: 'การติดเชื้อในโรงพยาบาล',
      about: { def: 'อัตราการติดเชื้อที่แผลผ่าตัด แยกตามประเภทแผล', formula: '(จำนวนผู้ป่วยผ่าตัดที่ติดเชื้อที่แผล ÷ จำนวนผู้ป่วยผ่าตัดทั้งหมด) × 100 · แยก Clean และ Clean-Contaminated',
        num: 'ช่อง “SSI แผล Clean” + “SSI แผล Clean-Contaminated”', den: 'ช่อง “ผ่าตัดแผล Clean” + “ผ่าตัดแผล Clean-Contaminated”', source: 'บันทึกเองรายเดือนต่อหอผู้ป่วย', note: 'การ์ดแสดงค่ารวม และแยกแต่ละประเภทแผล' } },
    { id: 'pi', group: 'quality', path: 'quality.pi', title: 'แผลกดทับที่เกิดในโรงพยาบาล (ระดับ 2 ขึ้นไป)', fmt: PER1000, unit: 'ต่อ 1,000 วันนอน', numLbl: 'แผลกดทับใหม่', denLbl: 'วันนอน', sub: 'ความปลอดภัยในการดูแล',
      about: { def: 'อัตราการเกิดแผลกดทับใหม่ (Hospital-acquired pressure injury) ระดับ 2 ขึ้นไป ขณะอยู่โรงพยาบาล', formula: '(จำนวนผู้ป่วยที่เกิดแผลกดทับใหม่ระดับ 2+ ÷ วันนอนรวม) × 1,000',
        num: 'ช่อง “แผลกดทับใหม่ ระดับ 2+ (ราย)”', den: '<b>วันนอนรวม (Patient days) จาก HOSxP อัตโนมัติ</b> ของหอ/เดือนที่มีการบันทึก (ดูวิธีนับวันนอนในหัวข้อ BOR)', source: 'ตัวตั้งบันทึกเอง · ตัวหาร <code>ipt</code>', note: '' } },
    { id: 'fall', group: 'quality', path: 'quality.fall', title: 'การพลัดตกหกล้มในผู้ป่วยใน', fmt: PER1000, unit: 'ต่อ 1,000 วันนอน', numLbl: 'พลัดตกหกล้ม (ครั้ง)', denLbl: 'วันนอน', sub: 'ความปลอดภัยในการดูแล',
      about: { def: 'อัตราการพลัดตกหกล้มขณะพักรักษาในโรงพยาบาล', formula: '(จำนวนครั้งที่พลัดตกหกล้ม ÷ วันนอนรวม) × 1,000',
        num: 'ช่อง “พลัดตกหกล้ม (ครั้ง)”', den: '<b>วันนอนรวมจาก HOSxP อัตโนมัติ</b> ของหอ/เดือนที่มีการบันทึก', source: 'ตัวตั้งบันทึกเอง · ตัวหาร <code>ipt</code>', note: '' } },
    { id: 'mederr', group: 'quality', path: 'quality.mederr', title: 'ความคลาดเคลื่อนทางยา ระดับ E ขึ้นไป', fmt: PER1000, unit: 'ต่อ 1,000 วันนอน', numLbl: 'อุบัติการณ์ E–I', denLbl: 'วันนอน', sub: 'ความปลอดภัยในการดูแล',
      about: { def: 'อุบัติการณ์ความคลาดเคลื่อนทางยาที่ทำให้เกิดอันตรายต่อผู้ป่วย (ระดับ E–I)', formula: '(จำนวนอุบัติการณ์ระดับ E–I ÷ วันนอนรวม) × 1,000 · การ์ดแสดงจำนวนครั้งรายเดือนด้วย',
        num: 'ช่อง “ความคลาดเคลื่อนทางยา ระดับ E–I (ครั้ง)”', den: '<b>วันนอนรวมจาก HOSxP อัตโนมัติ</b> ของหอ/เดือนที่มีการบันทึก', source: 'ตัวตั้งบันทึกเอง · ตัวหาร <code>ipt</code>', note: '' } },
    { id: 'txr', group: 'quality', path: 'quality.txr', title: 'ภาวะแทรกซ้อนจากการให้เลือด (Transfusion reaction)', fmt: PCT, numLbl: 'Reaction (ครั้ง)', denLbl: 'ยูนิตเลือดที่ให้', sub: 'ความปลอดภัยในการดูแล',
      about: { def: 'อัตราการเกิดปฏิกิริยาไม่พึงประสงค์จากการรับเลือด', formula: '(จำนวนครั้งที่เกิดปฏิกิริยา ÷ จำนวนยูนิตส่วนประกอบโลหิตที่ให้ทั้งหมด) × 100',
        num: 'ช่อง “Transfusion reaction (ครั้ง)”', den: 'ช่อง “ยูนิตเลือด/ส่วนประกอบโลหิตที่ให้”', source: 'บันทึกเองรายเดือนต่อหอผู้ป่วย', note: '' } },

    // ===== กลุ่ม 3 เตียง/ทรัพยากร =====
    { id: 'bor', group: 'beds', path: 'beds.bor', title: 'อัตราการครองเตียง (BOR)', fmt: { suffix: '%', dp: 1 }, numLbl: 'วันนอนรวม', denLbl: 'เตียง × วัน',
      about: { def: 'สัดส่วนการใช้เตียงเทียบกับเตียงที่เปิดให้บริการ', formula: '(วันนอนรวม ÷ (จำนวนเตียง × จำนวนวันในช่วงเวลา)) × 100',
        num: '<b>วันนอนรวม (Patient days)</b> นับแบบ midnight census จาก <code>ipt.regdate</code> – <code>ipt.dchdate</code>: นับทุกคืนที่ผู้ป่วยอยู่ในโรงพยาบาลภายในเดือนนั้น · รับและจำหน่ายวันเดียวกันนับ 1 วัน · ผู้ป่วยที่ยังไม่จำหน่ายนับถึงวันนี้',
        den: 'จำนวนเตียงของหอ (<code>ward.real_bedcount</code> เตียงจริง หรือ <code>ward.bedcount</code> เตียงตามกรอบ เลือกได้ที่ “ฐานเตียง”) × จำนวนวันในช่วง (ปีปัจจุบันนับถึงวันนี้)',
        source: '<code>ipt</code>, <code>ward</code>', note: 'ไม่นับ Home ward และหอที่ไม่มีเตียง · ผู้ป่วยย้ายหอ นับทั้ง admission ไว้ที่หอปัจจุบัน/หอที่จำหน่าย (<code>ipt.ward</code>)' } },
    { id: 'alos', group: 'beds', path: 'beds.alos', title: 'วันนอนเฉลี่ย (ALOS)', fmt: { suffix: ' วัน', dp: 2 }, numLbl: 'วันนอนของผู้จำหน่าย', denLbl: 'ผู้ป่วยจำหน่าย',
      about: { def: 'ระยะเวลานอนโรงพยาบาลเฉลี่ยต่อผู้ป่วยที่จำหน่าย', formula: 'วันนอนรวมของผู้ป่วยที่จำหน่าย ÷ จำนวนผู้ป่วยที่จำหน่ายทั้งหมด (รวมเสียชีวิต)',
        num: 'ผลรวม (<code>dchdate − regdate</code>) ของผู้ป่วยที่จำหน่ายในช่วงเวลา · รับและจำหน่ายวันเดียวกัน = 1 วัน', den: 'จำนวนผู้ป่วยที่จำหน่าย (<code>ipt.dchdate</code> ในช่วงเวลา)', source: '<code>ipt</code>', note: '' } },
    { id: 'readmit', group: 'beds', path: 'beds.readmit', title: 'กลับมารักษาซ้ำภายใน 28 วัน (Readmission)', fmt: PCT, numLbl: 'กลับมานอนซ้ำ', denLbl: 'ผู้ป่วยจำหน่าย',
      about: { def: 'ผู้ป่วยที่กลับมานอนโรงพยาบาลซ้ำด้วยโรคเดิมภายใน 28 วันหลังจำหน่าย', formula: '(จำนวนผู้ป่วยที่กลับมานอนซ้ำภายใน 28 วัน ÷ จำนวนผู้ป่วยที่จำหน่าย) × 100',
        num: 'ผู้ป่วยกลุ่มตัวหารที่มี admission ใหม่ของ HN เดียวกัน รับไว้ภายใน 0–28 วันหลังวันจำหน่าย และ <b>โรคหลักกลุ่มเดียวกัน (ICD-10 3 หลักแรก)</b>',
        den: 'ผู้ป่วยที่จำหน่ายในช่วงเวลา (ไม่นับเสียชีวิต)', source: '<code>ipt</code> + <code>iptdiag</code> (diagtype 1)',
        note: '<b>ยังแยก “ไม่ได้วางแผน” ไม่ได้</b> เพราะ <code>ipt.plan_admit</code> ไม่มีข้อมูล — การนัดมานอน (เช่น ให้เคมีบำบัด) จะถูกนับด้วย · ผู้ป่วยที่จำหน่ายช่วงท้ายปี ดูการกลับมาต่อได้อีก 28 วัน' } },
    { id: 'cmi', group: 'beds', path: 'beds.cmi', title: 'ดัชนีความยุ่งยากซับซ้อนของโรค (CMI)', fmt: { suffix: '', dp: 4 }, numLbl: 'ผลรวม AdjRW', denLbl: 'ผู้ป่วยที่มี AdjRW',
      about: { def: 'ค่าเฉลี่ยน้ำหนักสัมพัทธ์ที่ปรับแล้วต่อผู้ป่วยในที่จำหน่าย', formula: 'ผลรวม AdjRW ÷ จำนวนผู้ป่วยในที่จำหน่าย',
        num: 'ผลรวม <code>ipt.adjrw</code> ของผู้ป่วยที่จำหน่ายในช่วงเวลา', den: 'จำนวนผู้ป่วยที่จำหน่ายที่ <b>มีค่า AdjRW แล้ว</b> (ค่า &gt; 0)', source: '<code>ipt.adjrw</code>',
        note: 'HOSxP จะมี AdjRW หลังจัดกลุ่ม DRG (grouper) — ถ้าสัดส่วนที่มีค่ายังน้อย CMI จะยังไม่สะท้อนภาพรวม (การ์ดแสดงจำนวนที่มีค่า / จำหน่ายทั้งหมด)' } },
    { id: 'productivity', group: 'beds', path: 'beds.productivity', title: 'ผลิตภาพทางการพยาบาล (Nursing productivity)', fmt: { suffix: '%', dp: 1 }, numLbl: 'ชม. ที่ต้องการ', denLbl: 'ชม. ที่จัดให้จริง',
      about: { def: 'ความสมดุลระหว่างภาระงานตามประเภทผู้ป่วยกับอัตรากำลังที่จัดให้จริง', formula: '(ชั่วโมงการพยาบาลที่ต้องการตามประเภทผู้ป่วย ÷ ชั่วโมงการพยาบาลที่จัดให้จริงตามเวร) × 100 · ค่าเหมาะสม 85%–110%',
        num: 'ช่อง “ชั่วโมงการพยาบาลที่ต้องการ” (จำนวนผู้ป่วยแต่ละประเภท 1–5 × ชั่วโมงมาตรฐานของประเภทนั้น)', den: 'ช่อง “ชั่วโมงการพยาบาลที่จัดให้จริง” (RN / PN / NA ทุกเวร)', source: 'บันทึกเองรายเดือนต่อหอผู้ป่วย', note: '' } },
  ];
  const GROUPS = {
    moph: { title: 'ตัวชี้วัดกระทรวงสาธารณสุข (MOPH KPI ปี 2570)', icon: '🏛', desc: 'ดึงจาก HOSxP อัตโนมัติ (ipt, iptdiag)' },
    quality: { title: 'คุณภาพการพยาบาลและความปลอดภัย (THIP / HA / 2P Safety)', icon: '🛡', desc: 'ตัวตั้งบันทึกเองรายเดือน · วันนอนจาก HOSxP' },
    beds: { title: 'บริหารจัดการเตียง ประสิทธิภาพ และกำลังคน', icon: '🛏', desc: 'BOR / ALOS / Readmission / CMI จาก HOSxP · Productivity บันทึกเอง' },
  };
  const getPath = (o, p) => p.split('.').reduce((a, k) => (a ? a[k] : undefined), o);

  const fmtVal = (v, f) => {
    if (v === null || v === undefined || Number.isNaN(v)) return '–';
    const s = Number(v).toLocaleString('th-TH', { minimumFractionDigits: f.dp, maximumFractionDigits: f.dp });
    return (f.sign && v > 0 ? '+' : '') + s + (f.suffix || '');
  };
  // ผ่าน / ไม่ผ่าน ตามค่าเป้าหมาย
  function status(id, v, T) {
    const t = T && T[id];
    if (!t || v === null || v === undefined) return { cls: 'na', text: 'ไม่มีข้อมูล' };
    if (t.dir === 'range') {
      if (t.min === null && t.max === null) return { cls: 'none', text: 'ยังไม่ตั้งเป้าหมาย' };
      const ok = (t.min === null || v >= t.min) && (t.max === null || v <= t.max);
      return { cls: ok ? 'ok' : 'bad', text: `${ok ? '✔ ผ่าน' : '⚠ ไม่ผ่าน'} (เป้า ${t.min ?? ''}–${t.max ?? ''})` };
    }
    if (t.value === null || t.value === undefined) return { cls: 'none', text: 'ยังไม่ตั้งเป้าหมาย' };
    const ok = t.dir === 'gt' ? v >= t.value : (id === 'rta' ? v < t.value : v <= t.value);
    return { cls: ok ? 'ok' : 'bad', text: `${ok ? '✔ ผ่าน' : '⚠ ไม่ผ่าน'} (เป้า ${t.dir === 'gt' ? '≥' : id === 'rta' ? '<' : '≤'} ${t.value})` };
  }
  const targetText = (id, T) => {
    const t = T && T[id];
    if (!t) return '';
    if (t.dir === 'range') return t.min === null && t.max === null ? 'ยังไม่ตั้งเป้าหมาย' : `${t.min ?? ''}–${t.max ?? ''} ${t.unit || ''}`;
    return t.value === null ? 'ยังไม่ตั้งเป้าหมาย' : `${t.dir === 'gt' ? '≥' : id === 'rta' ? '<' : '≤'} ${t.value} ${t.unit || ''}`;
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
        <tr><td>ค่าเป้าหมาย</td><td>${esc(targetText(k.id, last && last.targets)) || '–'} <small class="muted">(แก้ได้ที่เมนู “บันทึกข้อมูลรายเดือน”)</small></td></tr>
        ${a.note ? `<tr><td>หมายเหตุ</td><td>${a.note}</td></tr>` : ''}
      </tbody></table></div>`;
  }
  const COMMON_ABOUT = `<div class="ipd-about"><h4>เงื่อนไขร่วมของทุกตัวชี้วัด</h4><ul>
    <li><b>ปีงบประมาณ</b> = 1 ต.ค. ถึง 30 ก.ย. (ปีงบ 2570 = 1 ต.ค. 2569 – 30 ก.ย. 2570) · ปีปัจจุบันนับถึงวันนี้</li>
    <li><b>ผู้ป่วยจำหน่าย</b> = <code>ipt.dchdate</code> อยู่ในช่วงเวลา · <b>เสียชีวิต</b> = <code>ipt.dchstts</code> 08 (Dead Still Birth), 09 (Dead) หรือ <code>ipt.dchtype</code> 08, 09</li>
    <li><b>โรคหลัก</b> = <code>iptdiag.diagtype = 1</code> · รหัส ICD-10 ใน HOSxP ไม่มีจุด (เช่น I21.0 = I210)</li>
    <li><b>หอผู้ป่วย</b> = <code>ipt.ward</code> (หอปัจจุบัน/หอที่จำหน่าย) · เลือก “ทุกหอผู้ป่วย” = ภาพรวมโรงพยาบาล</li>
    <li>กราฟแท่งในการ์ด = ค่ารายเดือน ต.ค.–ก.ย. · ชี้ที่แท่งเพื่อดูตัวตั้ง/ตัวหาร</li></ul></div>`;
  function openAbout(list, title) {
    $('aboutTitle').textContent = 'ℹ About · ' + title;
    $('aboutBody').innerHTML = COMMON_ABOUT + list.map(aboutHtml).join('');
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
    if (view === 'entry') return openAbout(KPIS.filter((k) => k.group === 'quality' || k.id === 'productivity'), 'ข้อมูลที่บันทึกเอง');
    const list = view === 'overview' ? KPIS : KPIS.filter((k) => k.group === view);
    openAbout(list, TITLES[view]);
  };

  // ---------- การ์ดตัวชี้วัด ----------
  function bars(k, o) {
    const vals = o.monthly.map((m) => m.value);
    const max = Math.max(...vals.filter((v) => v !== null).map((v) => Math.abs(v)), 0) || 1;
    return `<div class="mbars">${o.monthly.map((m, i) => {
      const v = m.value, h = v === null ? 0 : Math.max(3, (Math.abs(v) / max) * 100);
      const st = status(k.id, v, last.targets).cls;
      const tipTxt = `<b>${TH_M[i]}</b>${k.numLbl} ${num(m.num)} · ${k.denLbl} ${num(Math.round(m.den * 100) / 100)}<br>ค่า ${fmtVal(v, k.fmt)}`;
      return `<div class="mb" data-tip="${esc(tipTxt)}"><div class="mb-track"><i class="${v === null ? 'nil' : st}" style="height:${h}%"></i></div><span>${TH_M[i]}</span></div>`;
    }).join('')}</div>`;
  }
  function extraLines(k, o) {
    if (k.id === 'rta') return `<div class="kx">เสียชีวิต: ปีนี้ ${num(o.dead)} · ปีฐาน ${num(o.prevDead)} ราย<br>ปีฐาน = ${thDate(o.compare.from)} – ${thDate(o.compare.to)}</div>`;
    if (k.id === 'stroke') { const s = o.split; const r = (x) => (x.n ? ((x.dead / x.n) * 100).toFixed(2) + '%' : '–'); return `<div class="kx">เลือดออก I60–I62: ${num(s.hem.dead)}/${num(s.hem.n)} (${r(s.hem)}) · ขาดเลือด I63: ${num(s.isc.dead)}/${num(s.isc.n)} (${r(s.isc)}) · I64: ${num(s.oth.dead)}/${num(s.oth.n)}</div>`; }
    if (k.id === 'neonatal') return `<div class="kx">ตัวหารจาก <code>${esc(o.birthSource)}</code></div>`;
    if (k.id === 'ssi') { const r = (x) => (x.value === null ? '–' : x.value.toFixed(2) + '%'); return `<div class="kx">Clean: ${num(o.clean.num)}/${num(o.clean.den)} (${r(o.clean)}) · Clean-Contaminated: ${num(o.cc.num)}/${num(o.cc.den)} (${r(o.cc)})</div>`; }
    if (k.id === 'cmi') return `<div class="kx">มีค่า AdjRW ${num(o.coverage.withRw)} จากผู้ป่วยจำหน่าย ${num(o.coverage.discharges)} ราย (${o.coverage.discharges ? ((o.coverage.withRw / o.coverage.discharges) * 100).toFixed(1) : 0}%)</div>`;
    if (k.id === 'bor') return `<div class="kx">เตียงรวม ${num(o.beds)} เตียง (${o.basis === 'frame' ? 'ตามกรอบ' : 'เตียงจริง'}) · ไม่นับ Home ward</div>`;
    if (k.id === 'mederr') return `<div class="kx">รวม ${num(o.num)} ครั้ง</div>`;
    return '';
  }
  function card(k) {
    const o = getPath(last, k.path);
    const st = status(k.id, o.value, last.targets);
    const noData = o.den === 0 && o.num === 0;
    return `<div class="kcard st-${st.cls}">
      <div class="kc-head"><div><div class="kc-sub">${esc(k.sub || GROUPS[k.group].title.split(' (')[0])}</div><h3>${esc(k.title)}</h3></div>
        <button type="button" class="kc-about" data-about="${k.id}" title="คิดจากอะไร">ℹ</button></div>
      <div class="kc-val"><b>${fmtVal(o.value, k.fmt)}</b>${k.unit ? `<small>${esc(k.unit)}</small>` : ''}${k.valueNote ? `<small>${esc(k.valueNote)}</small>` : ''}</div>
      <div class="kc-nd">${esc(k.numLbl)} <b>${num(Math.round(o.num * 100) / 100)}</b> · ${esc(k.denLbl)} <b>${num(Math.round(o.den * 100) / 100)}</b></div>
      <div class="kc-status ${st.cls}">${noData && k.group === 'quality' ? 'ยังไม่มีการบันทึกข้อมูล' : esc(st.text)}</div>
      ${extraLines(k, o)}
      ${bars(k, o)}
    </div>`;
  }

  // ---------- views ----------
  const TITLES = { overview: 'ภาพรวมตัวชี้วัด', moph: 'ตัวชี้วัดกระทรวง (MOPH)', quality: 'คุณภาพและความปลอดภัย', beds: 'บริหารเตียงและทรัพยากร', entry: 'บันทึกข้อมูลรายเดือน' };
  let view = 'overview';
  const links = [...document.querySelectorAll('.menu a[data-view]')];
  function route() {
    const h = location.hash.slice(1);
    view = TITLES[h] ? h : 'overview';
    links.forEach((a) => a.classList.toggle('active', a.dataset.view === view));
    Object.keys(TITLES).forEach((v) => $('view-' + v).classList.toggle('hidden', v !== view));
    $('pageTitle').textContent = TITLES[view];
    document.title = TITLES[view] + ' · IPD ปี 70';
    $('btnAboutAll').textContent = view === 'entry' ? 'ℹ About · ข้อมูลที่บันทึกเอง' : 'ℹ About · หัวข้อนี้คิดจากอะไร';
    document.querySelector('.ipd-bedbasis').classList.toggle('hidden', !['overview', 'beds'].includes(view));
    if (view === 'entry') loadEntry(); else if (!last || stale) load();
  }
  window.addEventListener('hashchange', route);

  function subLine() {
    const w = $('ward').selectedOptions[0];
    const range = last && !last.empty ? `${thDate(last.start)} – ${thDate(last.lastDay)}` : '';
    $('pageSub').textContent = [hospName, `ปีงบประมาณ ${$('fy').value}`, range, w ? w.textContent : ''].filter(Boolean).join(' · ');
  }

  // ---------- โหลดข้อมูล ----------
  let last = null, stale = true, seq = 0;
  async function load() {
    const my = ++seq;
    alertEl.className = 'alert';
    const sec = $('view-' + view);
    sec.classList.add('loading');
    try {
      const d = await API.data('ipd_kpi', { fy: $('fy').value, ward: $('ward').value, beds: $('beds').value });
      if (my !== seq) return;
      last = d; stale = false;
      subLine();
      render();
    } catch (e) {
      if (my === seq) API.showAlert(alertEl, e.message, false);
    } finally {
      if (my === seq) sec.classList.remove('loading');
    }
  }
  function render() {
    if (!last) return;
    if (last.empty) { ['gridMoph', 'gridQuality', 'gridBeds', 'ovGroups'].forEach((id) => { $(id).innerHTML = `<div class="card empty">${esc(last.message)}</div>`; }); $('ovCounts').innerHTML = ''; return; }
    const c = last.counts;
    $('ovCounts').innerHTML = [
      ['รับไว้รักษา (admit)', num(c.admissions) + ' ราย', 'ตามวันรับในปีงบ'],
      ['จำหน่าย', num(c.discharges) + ' ราย', `เสียชีวิต ${num(c.deaths)} ราย`],
      ['วันนอนรวม (Patient days)', num(c.patientDays) + ' วัน', 'midnight census'],
      ['บันทึกข้อมูลหอผู้ป่วย', `${num(last.manual.records)} / ${num(last.manual.possible)}`, 'หอ-เดือน ที่บันทึกแล้ว'],
    ].map((k, i) => `<div class="kpi${i === 0 ? ' accent' : ''}"><div class="k-label">${k[0]}</div><div class="k-value">${k[1]}</div><div class="k-note">${k[2]}</div></div>`).join('');
    $('ovGroups').innerHTML = Object.entries(GROUPS).map(([g, G]) => `<div class="card ov-group">
      <div class="ov-head"><div><div class="card-title">${G.icon} ${esc(G.title)}</div><div class="card-sub">${esc(G.desc)}</div></div>
        <a class="btn btn-light btn-sm" href="#${g}">ดูรายละเอียด →</a></div>
      <div class="ov-tiles">${KPIS.filter((k) => k.group === g).map((k) => {
        const o = getPath(last, k.path), st = status(k.id, o.value, last.targets);
        return `<div class="ov-tile st-${st.cls}"><div class="ov-t">${esc(k.title)} <button type="button" class="kc-about sm" data-about="${k.id}" title="คิดจากอะไร">ℹ</button></div>
          <div class="ov-v">${fmtVal(o.value, k.fmt)} <small>${esc(k.unit || '')}</small></div>
          <div class="kc-status ${st.cls}">${o.den === 0 && o.num === 0 && k.group === 'quality' ? 'ยังไม่มีการบันทึกข้อมูล' : esc(st.text)}</div></div>`;
      }).join('')}</div></div>`).join('');
    $('gridMoph').innerHTML = KPIS.filter((k) => k.group === 'moph').map(card).join('');
    $('gridQuality').innerHTML = KPIS.filter((k) => k.group === 'quality').map(card).join('');
    $('qualityNote').innerHTML = `ตัวตั้ง/ตัวหารกลุ่มนี้มาจาก <a href="#entry">เมนูบันทึกข้อมูลรายเดือน</a> (HOSxP ไม่มีข้อมูล) · บันทึกแล้ว <b>${num(last.manual.records)}</b> จาก ${num(last.manual.possible)} หอ-เดือน`;
    $('gridBeds').innerHTML = KPIS.filter((k) => k.group === 'beds').map(card).join('');
    const bw = last.beds.bor.byWard.slice().sort((a, b) => (b.value ?? -1) - (a.value ?? -1));
    $('borSub').textContent = `วันนอนรวม ÷ (เตียง × จำนวนวัน) × 100 · ฐานเตียง: ${last.beds.bor.basis === 'frame' ? 'เตียงตามกรอบ (bedcount)' : 'เตียงจริง (real_bedcount)'} · เกณฑ์ ${targetText('bor', last.targets)}`;
    const maxB = Math.max(100, ...bw.map((w) => w.value || 0));
    $('borBody').innerHTML = bw.length ? bw.map((w, i) => {
      const st = status('bor', w.value, last.targets).cls;
      return `<tr><td class="c">${i + 1}</td><td>${esc(w.name)}</td><td class="num">${num(w.beds)}</td><td class="num">${num(w.pd)}</td><td class="num">${num(w.days)}</td>
        <td><div class="bor-bar"><div class="track"><i class="${st}" style="width:${((w.value || 0) / maxB) * 100}%"></i></div><b class="${st}">${fmtVal(w.value, { suffix: '%', dp: 1 })}</b></div></td></tr>`;
    }).join('') : '<tr><td colspan="6" class="empty">ไม่มีข้อมูล</td></tr>';
  }

  // ---------- บันทึกข้อมูลรายเดือน ----------
  const FIELDS = [
    { g: 'การติดเชื้อในโรงพยาบาล (IC)', items: [['vent_days', 'วันใส่เครื่องช่วยหายใจ (Ventilator days)'], ['vap', 'VAP (ครั้ง)'], ['cath_days', 'วันคาสายสวนปัสสาวะ (Catheter days)'], ['cauti', 'CAUTI (ครั้ง)'], ['cl_days', 'วันคาสายสวนหลอดเลือดส่วนกลาง (Central line days)'], ['clabsi', 'CLABSI (ครั้ง)']] },
    { g: 'การติดเชื้อที่ตำแหน่งผ่าตัด (SSI)', items: [['sx_clean', 'ผ่าตัดแผล Clean (ราย)'], ['ssi_clean', 'SSI แผล Clean (ราย)'], ['sx_cc', 'ผ่าตัดแผล Clean-Contaminated (ราย)'], ['ssi_cc', 'SSI แผล Clean-Contaminated (ราย)']] },
    { g: 'ความปลอดภัยในการดูแล', items: [['pi_new', 'แผลกดทับใหม่ ระดับ 2+ (ราย)'], ['falls', 'พลัดตกหกล้ม (ครั้ง)'], ['med_err', 'ความคลาดเคลื่อนทางยา ระดับ E–I (ครั้ง)'], ['blood_units', 'ยูนิตเลือด/ส่วนประกอบโลหิตที่ให้'], ['tx_reactions', 'Transfusion reaction (ครั้ง)']] },
    { g: 'อัตรากำลังทางการพยาบาล', items: [['nurse_req_hours', 'ชั่วโมงการพยาบาลที่ต้องการ (ตามประเภทผู้ป่วย 1–5)'], ['nurse_act_hours', 'ชั่วโมงการพยาบาลที่จัดให้จริง (RN/PN/NA ทุกเวร)']] },
  ];
  $('entryForm').innerHTML = FIELDS.map((G) => `<fieldset><legend>${G.g}</legend><div class="ef-grid">${G.items.map(([f, l]) =>
    `<label class="ef"><span>${l}</span><input type="number" min="0" step="any" inputmode="decimal" name="${f}"></label>`).join('')}</div></fieldset>`).join('');
  let entry = null;
  async function loadEntry() {
    const w = $('ward').value;
    $('entryWard').textContent = w ? $('ward').selectedOptions[0].textContent : '— เลือกหอผู้ป่วยที่ตัวกรองด้านบนก่อน —';
    $('entryForm').classList.toggle('disabled', !w);
    ['btnSaveEntry', 'btnDelEntry'].forEach((id) => { $(id).disabled = !w; });
    try {
      if (!w) {
        entry = null; $('monthChips').innerHTML = '';
        const d = await API.data('ipd_manual_get', { fy: $('fy').value, ward: '__none__' }).catch(() => null);
        if (d) drawTargets(d.targets); else if (last) drawTargets(last.targets);
        return;
      }
      entry = await API.data('ipd_manual_get', { fy: $('fy').value, ward: w });
      const sel = $('entryMonth').value;
      $('entryMonth').innerHTML = entry.months.map((m) => `<option value="${m.key}">${monthLabel(m.key)}</option>`).join('');
      const cur = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      $('entryMonth').value = entry.months.some((m) => m.key === sel) ? sel : entry.months.some((m) => m.key === cur) ? cur : entry.months[0].key;
      drawChips(); fillForm(); drawTargets(entry.targets);
    } catch (e) { API.showAlert(alertEl, e.message, false); }
  }
  function drawChips() {
    $('monthChips').innerHTML = entry.months.map((m, i) => `<button type="button" class="mchip${m.values ? ' done' : ''}${m.key === $('entryMonth').value ? ' sel' : ''}" data-m="${m.key}">${TH_M[i]} ${m.values ? '✔' : ''}</button>`).join('');
  }
  function fillForm() {
    const m = entry.months.find((x) => x.key === $('entryMonth').value);
    $('entryForm').querySelectorAll('input').forEach((inp) => { inp.value = m && m.values ? m.values[inp.name] : ''; });
    $('entryMsg').textContent = m && m.values && m.values.updated ? `บันทึกล่าสุด ${new Date(m.values.updated).toLocaleString('th-TH')}` : 'ยังไม่มีข้อมูลเดือนนี้';
  }
  $('entryMonth').addEventListener('change', () => { drawChips(); fillForm(); });
  $('monthChips').addEventListener('click', (e) => { const b = e.target.closest('[data-m]'); if (!b) return; $('entryMonth').value = b.dataset.m; drawChips(); fillForm(); });
  async function saveEntry(del) {
    const w = $('ward').value, month = $('entryMonth').value;
    if (!w) return;
    let values = null;
    if (!del) {
      values = {};
      for (const inp of $('entryForm').querySelectorAll('input')) {
        const v = inp.value.trim();
        if (v !== '' && (!Number.isFinite(Number(v)) || Number(v) < 0)) { inp.focus(); return API.showAlert(alertEl, 'กรุณากรอกตัวเลขที่ไม่ติดลบ', false); }
        values[inp.name] = v === '' ? 0 : Number(v);
      }
    } else if (!confirm(`ลบข้อมูล ${monthLabel(month)} ของ ${$('ward').selectedOptions[0].textContent}?`)) return;
    try {
      await API.busy($(del ? 'btnDelEntry' : 'btnSaveEntry'), () => API.data('ipd_manual_save', { ward: w, month, values }));
      $('entryMsg').textContent = del ? 'ลบข้อมูลแล้ว' : 'บันทึกแล้ว ✔';
      stale = true;
      await loadEntry();
      $('entryMsg').textContent = del ? 'ลบข้อมูลแล้ว' : 'บันทึกแล้ว ✔';
    } catch (e) { API.showAlert(alertEl, e.message, false); }
  }
  $('btnSaveEntry').onclick = () => saveEntry(false);
  $('btnDelEntry').onclick = () => saveEntry(true);

  // ค่าเป้าหมาย
  function drawTargets(T) {
    if (!T) return;
    $('targetGrid').innerHTML = KPIS.map((k) => {
      const t = T[k.id];
      if (!t) return '';
      const inp = (f, ph) => `<input type="number" step="any" data-k="${k.id}" data-f="${f}" value="${t[f] ?? ''}" placeholder="${ph}">`;
      const ctl = t.dir === 'range' ? `${inp('min', 'ต่ำสุด')}<span>–</span>${inp('max', 'สูงสุด')}` : `<span>${t.dir === 'gt' ? '≥' : k.id === 'rta' ? '<' : '≤'}</span>${inp('value', 'ไม่ตั้ง')}`;
      return `<label class="tg"><span class="tg-name">${esc(k.title)}</span><span class="tg-ctl">${ctl}<small>${esc(t.unit || '')}</small></span></label>`;
    }).join('');
  }
  $('btnSaveTargets').onclick = async () => {
    const targets = {};
    $('targetGrid').querySelectorAll('input').forEach((i) => { (targets[i.dataset.k] = targets[i.dataset.k] || {})[i.dataset.f] = i.value.trim(); });
    try {
      const r = await API.busy($('btnSaveTargets'), () => API.data('ipd_targets_save', { targets }));
      drawTargets(r.targets); stale = true;
      $('targetMsg').textContent = 'บันทึกค่าเป้าหมายแล้ว ✔';
    } catch (e) { API.showAlert(alertEl, e.message, false); }
  };

  // ---------- ตัวกรอง ----------
  ['fy', 'ward', 'beds'].forEach((id) => $(id).addEventListener('change', () => { stale = true; subLine(); if (view === 'entry') loadEntry(); else load(); }));
  $('btnLoad').onclick = () => { stale = true; if (view === 'entry') loadEntry(); else load(); };

  API.data('ipd_wards', {}).then((ws) => {
    $('ward').insertAdjacentHTML('beforeend', ws.map((w) => `<option value="${esc(w.ward)}">${esc(w.name)}${w.homeward ? ' (Home ward)' : ''}</option>`).join(''));
  }).catch((e) => API.showAlert(alertEl, e.message, false)).finally(route);
})();
