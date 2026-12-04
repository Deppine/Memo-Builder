/* ASCG Memo Builder — attach a bill, check what was read, download the memo. */
(() => {
const M = MemoFill;
const $ = id => document.getElementById(id);
const r2 = v => Math.round(v * 100) / 100;
const num = s => { const v = parseFloat(String(s == null ? '' : s).replace(/[,\s]/g, '')); return isFinite(v) ? v : 0; };
const money = v => M.money(v || 0);
const todayISO = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const LS = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
             set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };
$('ver').textContent = 'v' + APP_VERSION;

// ---------- people and defaults ----------
const SIGNERS = [{ name: 'นายธนาวิต อินทมาตย์', title: 'IT Support Manager' }, { name: 'นางสาวพนัสดา มงคลวิริยกิจ', title: 'Chief Operating Officer' }];
const DEFAULTS = { letterhead: 'asc', to: 'ดร.ธรรมนูญ จามจุรีย์', from: 'แผนก แอดวานซ์ ไอเซอร์วิส', dept: 'Development', attach: 'สำเนาบิล / ใบเสร็จรับเงิน',
  purposes: ['APPROVE'], reqName: 'นายภาษิต ภัทราพรพิสิฐ', reqTitle: 'Application Development Manager', signName: SIGNERS[0].name, signTitle: SIGNERS[0].title,
  apName: 'ดร.ธรรมนูญ จามจุรีย์', apTitle: 'Group Chief Executive Officer' };
const LH = { asc: 'Advanced Systems Consulting', ais: 'Advanced iService', apns: 'Advanced Personnel and Solutions', aac: 'Advanced Administration', t1j: 'The1Jobs' };
$('dlNames').innerHTML = [DEFAULTS.reqName, ...SIGNERS.map(s => s.name), DEFAULTS.apName].map(n => `<option value="${M.esc(n)}">`).join('');
$('dlTitles').innerHTML = [DEFAULTS.reqTitle, ...SIGNERS.map(s => s.title), DEFAULTS.apTitle].map(n => `<option value="${M.esc(n)}">`).join('');

// ---------- state ----------
const blankBill = () => ({ vendor: '', billNo: '', billDate: '', items: [{ name: '', qty: 1, unit: null, amount: 0 }], discount: 0, vatMode: 'none', readTotal: null, checks: [], how: 'manual', unsure: {} });
const S = { screen: 1, file: null, bill: blankBill(), zoom: 1,
  memo: { ...DEFAULTS, ...LS.get('memoSettings', {}), date: todayISO(), docNo: '', subject: '', subjectCustom: false, body: '', bodyCustom: false } };
const SETTINGS = ['letterhead', 'to', 'from', 'dept', 'attach', 'purposes', 'reqName', 'reqTitle', 'signName', 'signTitle', 'apName', 'apTitle'];
const saveSettings = () => { const o = {}; for (const k of SETTINGS) o[k] = S.memo[k]; LS.set('memoSettings', o); };

// ---------- screens ----------
function show(n) {
  S.screen = n;
  if (n === 3) S.edited = true;   // a memo was made from this bill
  if (n === 1) S.edited = false;
  [1, 2, 3].forEach(i => { $('scr' + i).classList.toggle('hidden', i !== n); $('st' + i).className = i < n ? 'done' : i === n ? 'on' : ''; });
  if (n === 2) renderBill();
  if (n === 3) renderMemo();
  if (n === 1) renderHistory();
  scrollTo(0, 0);
}

// ---------- 1 · attach ----------
const drop = $('drop');
// the box opens the file picker; the two buttons do their own thing
drop.addEventListener('click', e => { if (!e.target.closest('#manual')) $('file').click(); });
$('pick').addEventListener('click', e => { e.stopPropagation(); $('file').click(); });
drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
drop.addEventListener('dragleave', () => drop.classList.remove('over'));
drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files[0]) attach(e.dataTransfer.files[0]); });
$('file').addEventListener('change', e => { if (e.target.files[0]) attach(e.target.files[0]); e.target.value = ''; });
document.addEventListener('paste', e => {
  if (S.screen !== 1) return;
  const it = [...(e.clipboardData?.items || [])].find(i => i.type.startsWith('image/') || i.type === 'application/pdf');
  if (it) attach(it.getAsFile());
});
$('manual').addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); S.file = null; S.bill = blankBill(); resetMemoText(); show(2); });
$('errManual').addEventListener('click', () => { S.bill = blankBill(); S.bill.how = 'manual'; resetMemoText(); show(2); });

let busy = false;
async function attach(file) {
  if (busy) return; busy = true;
  $('err').classList.add('hidden'); $('busy').classList.remove('hidden'); $('busyName').textContent = 'กำลังอ่าน ' + (file.name || 'รูปที่วาง');
  const say = m => { $('busyMsg').textContent = m; };
  const t0 = performance.now();
  try {
    const r = await BillReader.read(file, say);
    S.file = { name: file.name || 'รูปที่วาง.png', url: URL.createObjectURL(r.image), image: r.image, w: r.w, h: r.h, how: r.how, ms: performance.now() - t0, text: r.text };
    S.bill = fromReading(r.bill, r.how);
    resetMemoText();
    S.zoom = 1;
    show(2);
  } catch (e) {
    console.error(e);
    S.file = null;
    $('errMsg').textContent = 'อ่านบิลไม่สำเร็จ' + (e && e.message === 'load' ? ' (ครั้งแรกต้องต่ออินเทอร์เน็ตเพื่อโหลดตัวอ่าน)' : '') + ' ลองไฟล์อื่น หรือกรอกเองได้';
    $('err').classList.remove('hidden');
  } finally { busy = false; $('busy').classList.add('hidden'); }
}
/** a reading of the bill -> what the review screen edits */
function fromReading(b, how) {
  const ocr = /^ocr|pdf-ocr/.test(how);
  const items = b.items.length ? b.items.map(i => ({ name: i.name || '', qty: i.qty || 1, unit: i.unit != null ? i.unit : (i.amount && i.qty ? r2(i.amount / i.qty) : null), amount: i.amount || 0, fixed: !!i.fixed })) : blankBill().items;
  return { vendor: b.vendor || '', billNo: b.billNo || '', billDate: b.billDate || '', items, discount: b.discount || 0, vatMode: b.vatMode || 'none',
    readTotal: b.total != null ? b.total : null, checks: b.checks || [], how, unsure: ocr ? { vendor: !!b.vendor, billNo: !!b.billNo } : {} };
}

function renderHistory() {
  const h = LS.get('memoHistory', []).filter(x => x.subject && x.total > 0);
  LS.set('memoHistory', h);
  $('histList').innerHTML = h.length ? h.slice(0, 6).map((x, i) => `<div class="row"><div><div class="t">${M.esc(x.subject)}</div><div class="m">${M.esc([x.vendor, x.billDate && M.thaiDate(x.billDate)].filter(Boolean).join(' · ') || M.thaiDate(x.date))}</div></div><div class="n">${money(x.total)}</div><button type="button" class="btn sm" data-reuse="${i}">ใช้ซ้ำ</button></div>`).join('')
    : '<div class="row"><div class="m">memo ที่ดาวน์โหลดแล้วจะแสดงที่นี่ กดเพื่อเปิดแก้หรือดาวน์โหลดอีกครั้ง (เก็บไว้ในเครื่องนี้เท่านั้น)</div></div>';
}
$('histList').addEventListener('click', e => {
  const b = e.target.closest('[data-reuse]'); if (!b) return;
  const x = LS.get('memoHistory', [])[+b.dataset.reuse]; if (!x) return;
  S.file = null; S.bill = { ...blankBill(), ...x.bill, unsure: {} }; resetMemoText(); show(2);
});

// ---------- 2 · check the bill ----------
function calc(b = S.bill) {
  const sub = r2(b.items.reduce((a, x) => a + (num(x.amount)), 0));
  const disc = Math.max(0, num(b.discount)), net = r2(sub - disc);
  let pre = net, vat = 0, total = net;
  if (b.vatMode === 'add') { vat = r2(net * 0.07); total = r2(net + vat); }
  if (b.vatMode === 'included') { vat = r2(net * 7 / 107); pre = r2(net - vat); }
  return { sub, disc, net, pre, vat, total };
}
function itemsTitle(items) {
  const n = items.map(x => x.name.trim()).filter(Boolean);
  return n.length <= 1 ? (n[0] || '') : n.length === 2 ? `${n[0]} และ ${n[1]}` : `${n[0]} และอื่น ๆ รวม ${n.length} รายการ`;
}

function renderBill() {
  const f = S.file;
  $('fName').textContent = f ? f.name : 'ไม่มีรูปบิล';
  $('fHow').textContent = f ? '· ' + ({ pdf: 'อ่านจาก PDF โดยตรง', 'pdf-ocr': 'PDF แบบสแกน อ่านจากรูป', ocr: 'อ่านจากรูป', ocr2: 'อ่านจากรูป (ตรวจ 2 รอบ)' }[f.how] || '') : '';
  $('view').classList.toggle('empty', !f);
  $('noImg').classList.toggle('hidden', !!f); $('bImg').classList.toggle('hidden', !f);
  if (f) { $('bImg').src = f.url; requestAnimationFrame(applyZoom); }
  for (const k of ['vendor', 'billNo', 'billDate']) { $(k).value = S.bill[k]; $(k).classList.toggle('chk', !!S.bill.unsure[k]); }
  labelUnsure();
  renderRows(); renderTotals();
}
function labelUnsure() {
  for (const k of ['vendor', 'billNo']) {
    const lab = $(k).parentElement.querySelector('.lt'); let t = lab.querySelector('.tag');
    if (S.bill.unsure[k] && !t) { t = document.createElement('span'); t.className = 'tag'; t.textContent = 'ตรวจกับรูป'; lab.append(t); } // beside the label, so fields stay in line
    if (!S.bill.unsure[k] && t) t.remove();
  }
}
function applyZoom() {
  const f = S.file; if (!f) return;
  const box = $('view').clientWidth - 32;
  $('bImg').style.width = Math.round(Math.min(box, f.w) * S.zoom) + 'px';
}
$('zIn').addEventListener('click', () => { S.zoom = Math.min(4, S.zoom * 1.25); applyZoom(); });
$('zOut').addEventListener('click', () => { S.zoom = Math.max(0.4, S.zoom / 1.25); applyZoom(); });
addEventListener('resize', () => { if (S.screen === 2) applyZoom(); if (S.screen === 3) fitPages(); });
// leaving the bill screen drops the bill: ask first when the user has already worked on it
/** our own confirm box: resolves true when the user chooses to discard */
function askDiscard() {
  const d = $('ask');
  return new Promise(res => {
    d.returnValue = '';
    d.addEventListener('close', () => res(d.returnValue === 'yes'), { once: true });
    d.showModal(); $('askNo').focus();
  });
}
$('ask').addEventListener('click', e => { if (e.target === $('ask')) $('ask').close('no'); });   // click outside the box = stay
async function leaveBill() {
  if (S.edited && !S.saved && !(await askDiscard())) return;
  S.edited = false; S.saved = false; show(1);
}
$('again').addEventListener('click', leaveBill);
// a finished step in the top bar takes you back to it
$('st1').addEventListener('click', () => { if (S.screen > 1) leaveBill(); });
$('st2').addEventListener('click', () => { if (S.screen === 3) show(2); });
$('back1').addEventListener('click', leaveBill);
$('scr2').addEventListener('input', () => { S.edited = true; S.saved = false; });
$('scr3').addEventListener('input', () => { S.saved = false; });
$('scr2').addEventListener('click', e => { if (e.target.closest('.seg button, #addRow, #rows button')) S.edited = true; });
for (const k of ['vendor', 'billNo', 'billDate']) $(k).addEventListener('input', () => { S.bill[k] = $(k).value; S.bill.unsure[k] = false; $(k).classList.remove('chk'); labelUnsure(); });

const fmt = v => v ? money(v) : '';
function renderRows() {
  $('rows').innerHTML = S.bill.items.map((x, i) => `<tr data-i="${i}">
    <td>${i + 1}</td>
    <td><input data-k="name" value="${M.esc(x.name)}" aria-label="รายการที่ ${i + 1}" placeholder="ชื่อสินค้า / บริการ"></td>
    <td class="q"><input class="num" data-k="qty" value="${M.esc(x.qty)}" inputmode="decimal" aria-label="จำนวน"></td>
    <td style="width:130px"><input class="num" data-k="unit" value="${M.esc(fmt(x.unit))}" inputmode="decimal" aria-label="ราคาต่อหน่วย" placeholder="0.00"></td>
    <td style="width:150px"${x.fixed ? ' class="chk" title="ระบบแก้ยอดแถวนี้จาก จำนวน × ราคา เพราะตัวเลขในรูปอ่านไม่ชัด"' : ''}><input class="num" data-k="amount" value="${M.esc(fmt(x.amount))}" inputmode="decimal" aria-label="จำนวนเงิน" placeholder="0.00"></td>
    <td class="x"><button type="button" class="icon" data-del="${i}" aria-label="ลบรายการ ${i + 1}"><svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="m6 6 8 8M14 6l-8 8"/></svg></button></td></tr>`).join('');
}
$('rows').addEventListener('input', e => {
  const tr = e.target.closest('tr'), k = e.target.dataset.k; if (!tr || !k) return;
  const x = S.bill.items[+tr.dataset.i];
  if (k === 'name') x.name = e.target.value;
  else {
    x[k] = num(e.target.value);
    if (k === 'qty' || k === 'unit') { if (x.unit) { x.amount = r2((x.qty || 1) * x.unit); tr.querySelector('[data-k=amount]').value = fmt(x.amount); } }
    if (k === 'amount' && x.qty) x.unit = r2(x.amount / (x.qty || 1));
    x.fixed = false; tr.querySelector('td:nth-child(5)').classList.remove('chk');
  }
  renderTotals();
});
$('rows').addEventListener('focusout', e => { const k = e.target.dataset && e.target.dataset.k; if (k === 'unit' || k === 'amount') e.target.value = fmt(num(e.target.value)); });
$('rows').addEventListener('click', e => {
  const b = e.target.closest('[data-del]'); if (!b) return;
  S.bill.items.splice(+b.dataset.del, 1); if (!S.bill.items.length) S.bill.items.push({ name: '', qty: 1, unit: null, amount: 0 });
  renderRows(); renderTotals();
});
$('addRow').addEventListener('click', () => { S.bill.items.push({ name: '', qty: 1, unit: null, amount: 0 }); renderRows(); renderTotals(); $('rows').lastElementChild.querySelector('input').focus(); });
$('disc').addEventListener('input', () => { S.bill.discount = num($('disc').value); renderTotals(true); });
$('disc').addEventListener('focusout', () => { $('disc').value = S.bill.discount ? money(S.bill.discount) : ''; });
document.querySelectorAll('.seg button').forEach(b => b.addEventListener('click', () => { S.bill.vatMode = b.dataset.v; renderTotals(); }));

const WHY = { items: 'ผลรวมรายการตรงกับบิล', discount: 'หักส่วนลดตรงกับบิล', vat: 'VAT 7% ตรงกับบิล', 'vat-inferred': 'VAT 7% คำนวณจากยอดในบิล', total: 'ตรงกับยอดทั้งสิ้น', 'total-label': 'ใช้ยอดทั้งสิ้นตามบิล' };
function renderTotals(keepDisc) {
  const b = S.bill, c = calc();
  if (!keepDisc) $('disc').value = b.discount ? money(b.discount) : '';
  $('tSub').textContent = money(c.sub);
  $('tPre').textContent = money(c.pre); $('tVat').textContent = money(c.vat);
  $('rPre').classList.toggle('hidden', b.vatMode === 'none'); $('rVat').classList.toggle('hidden', b.vatMode === 'none');
  $('tVat').previousElementSibling.textContent = b.vatMode === 'included' ? 'ภาษีมูลค่าเพิ่ม 7% (รวมอยู่ในยอดแล้ว)' : 'ภาษีมูลค่าเพิ่ม 7%';
  $('tTot').textContent = money(c.total) + ' บาท'; $('barTot').textContent = money(c.total) + ' บาท';
  $('tWords').textContent = c.total ? '(' + M.bahtText(c.total, true) + ')' : '';
  document.querySelectorAll('.seg button').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.v === b.vatMode)));
  // banner: does what we have still add up to what the bill says?
  const ban = $('banner'), named = b.items.some(x => x.name.trim()), priced = c.total > 0;
  let cls = 'warn', title, sub, pills = [];
  if (b.how === 'manual') { cls = 'ok'; title = 'กรอกรายการจากบิลได้เลย'; sub = 'ใส่ชื่อ จำนวน และราคา ระบบรวมยอด หักส่วนลด และคิด VAT ให้'; }
  else if (!priced) { title = 'ไม่พบยอดเงินในบิล'; sub = 'ใส่จำนวนเงินของแต่ละรายการเองได้ โดยดูจากรูปบิลด้านซ้าย'; }
  else if (b.readTotal != null && Math.abs(b.readTotal - c.total) <= 0.02) {
    cls = 'ok'; title = 'ตัวเลขในบิลลงกันครบ ใช้ยอดนี้ได้';
    sub = b.checks.some(k => k.startsWith('vat')) ? 'ระบบตรวจสอบความถูกต้องของภาษีและยอดรวมอัตโนมัติเรียบร้อยแล้ว' : 'ระบบตรวจสอบยอดรวมกับบิลอัตโนมัติเรียบร้อยแล้ว';
    pills = b.checks.length ? b.checks.map(k => WHY[k]).filter(Boolean) : ['ตรงกับยอดในบิล'];
  } else if (b.readTotal != null) { title = `ยอดที่คำนวณ ${money(c.total)} ไม่ตรงกับยอดในบิล ${money(b.readTotal)}`; sub = 'ตรวจจำนวนเงินแต่ละรายการ ส่วนลด และ VAT กับรูปบิลอีกครั้ง'; }
  else { title = 'ไม่พบยอดรวมในบิลให้เทียบ'; sub = 'ตรวจรายการและยอดกับรูปบิลก่อนไปต่อ'; }
  if (!named && priced) { cls = 'warn'; pills = ['ยังไม่มีชื่อรายการ ใส่ชื่อสินค้าก่อนสร้าง memo']; }
  // the checks cover the numbers only: names read from a picture can still be misread
  const noteNames = named && /ocr/.test(b.how || '');
  const esc = t => String(t).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
  const SVG = (w, sw, body) => `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
  const icon = cls === 'ok' ? SVG(24, 2.2, '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>')
    : SVG(24, 2.2, '<path d="M12 3 2 20h20L12 3z"/><path d="M12 10v4M12 17h.01"/>');
  const mark = cls === 'ok' ? SVG(14, 2.5, '<polyline points="20 6 9 17 4 12"/>') : SVG(14, 2.5, '<circle cx="12" cy="12" r="9"/><path d="M12 8v4M12 16h.01"/>');
  ban.className = 'banner ' + cls;
  ban.innerHTML = `<div class="ic">${icon}</div><div class="bd"><h3>${esc(title)}</h3><p class="sub">${esc(sub)}</p>`
    + (pills.length || noteNames ? '<div class="pills">' + pills.map(t => `<span class="pill">${mark}${esc(t)}</span>`).join('')
      + (noteNames ? `<span class="pill look">${SVG(14, 2.5, '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>')}ตรวจชื่อรายการกับรูปอีกครั้ง</span>` : '') + '</div>' : '') + '</div>';
}
$('next').addEventListener('click', () => {
  if (!S.bill.items.some(x => x.name.trim())) { const i = $('rows').querySelector('[data-k=name]'); i.focus(); i.classList.add('chk'); return; }
  if (!(calc().total > 0)) { $('rows').querySelector('[data-k=amount]').focus(); return; }
  show(3);
});

// ---------- 3 · the memo ----------
function resetMemoText() { S.memo.subjectCustom = false; S.memo.bodyCustom = false; S.memo.subject = ''; S.memo.body = ''; }
function autoText() {
  const b = S.bill, c = calc(), title = itemsTitle(b.items);
  if (!S.memo.subjectCustom) S.memo.subject = title ? 'ขอเบิกค่าซื้อ ' + title : '';
  if (!S.memo.bodyCustom) S.memo.body = M.bodyText({ item: title, project: '', dept: S.memo.dept, purpose: '', via: '', vendor: b.vendor, billNo: b.billNo, billDate: b.billDate,
    gross: c.disc > 0 ? c.sub : 0, discount: c.disc, currency: 'THB', extra: '' });
}
const MEMO_FIELDS = ['letterhead|lh', 'to', 'date', 'from', 'docNo', 'subject', 'dept', 'attach', 'body', 'reqName', 'reqTitle', 'signName', 'signTitle', 'apName', 'apTitle'];
function renderMemo() {
  if (!LH_IMG[S.memo.letterhead]) { S.memo.letterhead = 'asc'; saveSettings(); }   // ASCGroup / old iService headers were removed
  autoText();
  for (const p of MEMO_FIELDS) { const [k, id] = p.split('|'); $(id || k).value = S.memo[k] || ''; }
  document.querySelectorAll('.purp input').forEach(c => { c.checked = S.memo.purposes.includes(c.value); });
  $('bodyMode').textContent = S.memo.bodyCustom ? '· แก้เองแล้ว' : '· สร้างจากบิล';
  sgView(); renderPages();
  $('amtBox').textContent = money(calc().total) + ' บาท';
}
function sgView() { $('vReq').textContent = S.memo.reqName; $('vSign').textContent = S.memo.signName; $('vAp').textContent = S.memo.apName; }
for (const p of MEMO_FIELDS) {
  const [k, id] = p.split('|');
  $(id || k).addEventListener('input', () => {
    S.memo[k] = $(id || k).value;
    if (k === 'subject') S.memo.subjectCustom = true;
    if (k === 'body') { S.memo.bodyCustom = true; $('bodyMode').textContent = '· แก้เองแล้ว'; }
    if (k === 'to' && S.memo.apName === S.memo._lastTo) { S.memo.apName = S.memo.to; $('apName').value = S.memo.to; }
    if (k === 'dept' && !S.memo.bodyCustom) { autoText(); $('body').value = S.memo.body; }
    if (SETTINGS.includes(k)) saveSettings();
    sgView(); renderPages();
  });
}
$('to').addEventListener('focus', () => { S.memo._lastTo = S.memo.to; });
$('lh').addEventListener('change', () => { S.memo.letterhead = $('lh').value; saveSettings(); renderPages(); });
document.querySelectorAll('.purp input').forEach(c => c.addEventListener('change', () => { S.memo.purposes = [...document.querySelectorAll('.purp input:checked')].map(x => x.value); saveSettings(); renderPages(); }));
$('sgEdit').addEventListener('click', () => { const open = $('sgForm').classList.toggle('hidden'); $('sgView').classList.toggle('hidden', !open); $('sgEdit').textContent = open ? 'แก้ไข' : 'เสร็จ'; });
$('regen').addEventListener('click', () => { S.memo.bodyCustom = false; S.memo.subjectCustom = false; renderMemo(); });
$('back2').addEventListener('click', () => show(2));

function lhSrc(k) { return 'data:image/jpeg;base64,' + LH_IMG[k]; }
function memoData() {
  const b = S.bill, c = calc(), m = S.memo;
  return { b, c, m, items: b.items.filter(x => x.name.trim()).map(x => ({ name: x.name.trim(), qty: x.qty || 1, amount: num(x.amount) })), showVat: b.vatMode !== 'none' };
}
function pageHTML() {
  const { b, c, m, items, showVat } = memoData(), e = M.esc;
  const cb = k => (m.purposes.includes(k) ? '☑' : '☐');
  const lines = String(m.body || '').split('\n').map(l => l.trim()).filter(Boolean);
  const foot = `<div class="ft"><span>${e(LH[m.letterhead] || '')} · บันทึกข้อความภายใน</span><span>หน้า PAGE</span></div>`;
  const p1 = `<div class="pg"><img class="lh" src="${lhSrc(m.letterhead)}" alt="" data-go="lh">
    <div class="ti"><b>INTERNAL MEMORANDUM</b><span>บันทึกข้อความภายใน</span></div>
    <table class="hd"><tr><td class="l"><b>เรียน</b><i>To</i></td><td data-go="to">${e(m.to)}</td><td class="l" style="width:80px"><b>วันที่</b><i>Date</i></td><td style="width:150px" data-go="date">${e(M.thaiDate(m.date))}</td></tr>
    <tr><td class="l"><b>จาก</b><i>From</i></td><td data-go="from">${e(m.from)}</td><td class="l"><b>เลขที่</b><i>No.</i></td><td data-go="docNo">${e(m.docNo || '')}</td></tr>
    <tr><td class="l"><b>เรื่อง</b><i>Subject</i></td><td colspan="3" data-go="subject">${e(m.subject)}</td></tr>
    <tr><td class="l"><b>เอกสารแนบ</b><i>Attachment</i></td><td colspan="3" data-go="attach">${e(m.attach)}</td></tr></table>
    <table class="pp" data-go="purp"><tr><td style="border-right:0">${cb('INFO')} เพื่อทราบ<i>For your information</i></td><td style="border-left:0;border-right:0">${cb('APPROVE')} เพื่อการอนุมัติ<i>For your approval</i></td><td style="border-left:0;border-right:0">${cb('PROCESS')} เพื่อดำเนินการ<i>On process</i></td><td style="border-left:0">${cb('REQUEST')} ตามที่ท่านร้องขอ<i>As you requested</i></td></tr></table>
    <div class="sec">รายละเอียด</div>
    <div class="bd" data-go="body">${lines.map(l => `<p>${e(l)}</p>`).join('')}</div>
    ${items.length > 1 ? `<table class="itab" data-go="items"><thead><tr><td style="width:56px">ลำดับ</td><td>รายการ</td><td style="width:70px">จำนวน</td><td style="width:120px">จำนวนเงิน</td></tr></thead><tbody>${items.map((x, i) => `<tr><td style="text-align:center">${i + 1}</td><td>${e(x.name)}</td><td style="text-align:center">${x.qty}</td><td style="text-align:right">${x.amount ? money(x.amount) : ''}</td></tr>`).join('')}</tbody></table>` : ''}
    <table class="amt" data-go="items">${showVat ? `<tr><td>ราคาก่อนภาษีมูลค่าเพิ่ม</td><td>${money(c.pre)}</td></tr><tr><td>ภาษีมูลค่าเพิ่ม 7%</td><td>${money(c.vat)}</td></tr>` : ''}<tr class="tt"><td>รวมทั้งสิ้น (บาท)</td><td>${money(c.total)}</td></tr></table>
    <p class="aw">(${e(M.bahtText(c.total, true))})</p>
    <p class="close">จึงเรียนมาเพื่อโปรดพิจารณาอนุมัติ</p>
    <table class="sig" data-go="sign"><thead><tr><td>ผู้ขอเบิก</td><td>ผู้ตรวจสอบ</td><td>ผู้อนุมัติ</td></tr></thead><tr>
      <td><div class="dec"></div><div class="ln"></div><div class="nm">( ${e(m.reqName)} )</div><div class="tl">${e(m.reqTitle)}</div><div class="dt">วันที่ ____/____/______</div></td>
      <td><div class="dec">☐ เห็นควร &nbsp; ☐ ไม่เห็นควร</div><div class="ln"></div><div class="nm">( ${e(m.signName)} )</div><div class="tl">${e(m.signTitle)}</div><div class="dt">วันที่ ____/____/______</div></td>
      <td><div class="dec">☐ อนุมัติ &nbsp; ☐ ไม่อนุมัติ</div><div class="ln"></div><div class="nm">( ${e(m.apName)} )</div><div class="tl">${e(m.apTitle)}</div><div class="dt">วันที่ ____/____/______</div></td></tr></table>
    ${foot}</div>`;
  const p2 = S.file ? `<div class="pg"><img class="lh" src="${lhSrc(m.letterhead)}" alt=""><div class="ev" data-go="bill"><p>เอกสารแนบ: ${e(m.attach)}</p><img src="${S.file.url}" alt="รูปบิล"></div>${foot}</div>` : '';
  const pages = [p1, p2].filter(Boolean);
  return pages.map((p, i) => p.replace('หน้า PAGE', `หน้า ${i + 1}/${pages.length}`)).join('');
}
/** page numbers in the footers when the memo itself takes more than one sheet: "หน้า 2/3" on its last sheet */
function numberSheets(root, sheets) {
  const pgs = [...root.querySelectorAll('.pg')], n = sheets + pgs.length - 1;
  pgs.forEach((pg, i) => { const f = pg.querySelector('.ft span:last-child'); if (f) f.textContent = `หน้า ${i === 0 ? sheets : sheets + i}/${n}`; });
}
function renderPages() {
  const html = pageHTML();
  $('pages').innerHTML = html.split('<div class="pg">').filter(Boolean).map(p => '<div class="pw"><div class="pg">' + p + '</div>').join('');
  // a long memo runs past one A4 sheet: count the sheets and mark where each ends
  const memo = $('pages').querySelector('.pg'), sheets = memo ? Math.max(1, Math.ceil((memo.scrollHeight - 2) / 1123)) : 1;
  if (memo) memo.classList.toggle('multi', sheets > 1);
  S.sheets = sheets; numberSheets($('pages'), sheets);
  const n = sheets + (S.file ? 1 : 0);
  $('pgInfo').innerHTML = `ตัวอย่าง A4 · ${n} หน้า` + (S.file ? ' (หน้าสุดท้ายคือรูปบิล)' : '')
    + (sheets > 1 ? ` · <span class="pginfo-warn">memo ยาว ${sheets} หน้า (เส้นสีส้มคือรอยต่อหน้า)</span>` : '');
  $('amtBox').textContent = money(calc().total) + ' บาท';
  fitPages();
}
function fitPages() {
  const w = $('pages').clientWidth; if (!w) return;
  const sc = Math.min(1, w / 794);
  for (const pw of $('pages').children) { const pg = pw.firstElementChild; pg.style.transform = `scale(${sc})`; pw.style.height = Math.ceil(pg.offsetHeight * sc) + 'px'; pw.style.width = Math.ceil(794 * sc) + 'px'; }
}
// click a part of the memo to edit it
const GO = { lh: 'lh', to: 'to', date: 'date', from: 'from', docNo: 'docNo', subject: 'subject', attach: 'attach', purp: 'more', body: 'body', items: 'back', sign: 'sign', bill: 'back' };
$('pages').addEventListener('click', e => {
  const t = e.target.closest('[data-go]'); if (!t) return;
  const g = GO[t.dataset.go];
  if (g === 'back') return show(2);
  if (g === 'sign') { if ($('sgForm').classList.contains('hidden')) $('sgEdit').click(); $('reqName').focus(); return; }
  if (g === 'more') { $('more').open = true; $('more').scrollIntoView({ block: 'center' }); return; }
  if (g === 'attach' || g === 'body') $('more').open = true;
  $(g).focus(); $(g).scrollIntoView({ block: 'center', behavior: 'smooth' });
});

// ---------- download ----------
function b64bytes(b64) { const s = atob(b64); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
/** the bill picture for the Word file: PNG, at most 1600 px on the long side */
async function billPng() {
  if (!S.file) return null;
  const bmp = await createImageBitmap(S.file.image);
  const sc = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * sc); c.height = Math.round(bmp.height * sc);
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise(ok => c.toBlob(ok, 'image/png'));
  return { bytes: new Uint8Array(await blob.arrayBuffer()), w: c.width, h: c.height };
}
function fileName(ext) {
  const t = itemsTitle(S.bill.items).replace(/และอื่น ๆ.*$/, '').trim();
  const slug = t.replace(/[^\wก-๙]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'Request';
  const d = S.memo.date.split('-'); return `Memo_${slug}_${d[2]}${d[1]}${d[0]}.${ext}`;
}
function saveFile(blob, name) {
  const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
function remember() {
  S.saved = true;
  const c = calc(), h = LS.get('memoHistory', []);
  if (!(c.total > 0) || !S.memo.subject.trim()) return; // nothing worth keeping
  const bill = { vendor: S.bill.vendor, billNo: S.bill.billNo, billDate: S.bill.billDate, items: S.bill.items, discount: S.bill.discount, vatMode: S.bill.vatMode, readTotal: S.bill.readTotal, checks: S.bill.checks, how: 'manual' };
  h.unshift({ date: S.memo.date, subject: S.memo.subject, vendor: S.bill.vendor, billDate: S.bill.billDate, total: c.total, bill });
  LS.set('memoHistory', h.slice(0, 30));
}
$('word').addEventListener('click', async () => {
  const btn = $('word'); btn.disabled = true; $('dlMsg').textContent = 'กำลังสร้างไฟล์ Word…';
  try {
    const { c, m, items, showVat } = memoData(), k = m.letterhead;
    const header = b64bytes(LH_IMG[k]);
    const bytes = await M.fill(JSZip, b64bytes(TPL_B64), {}, {
      dateText: M.thaiDate(m.date), to: m.to, from: m.from, docNo: m.docNo, subject: m.subject, attach: m.attach, body: m.body, purposes: m.purposes,
      reqName: m.reqName, reqTitle: m.reqTitle, signName: m.signName, signTitle: m.signTitle, apName: m.apName, apTitle: m.apTitle,
      letterhead: k, footName: LH[k], items, amt: { net: c.pre, vat: c.vat, total: c.total, words: M.bahtText(c.total, true), showVat } }, await billPng(), { header });
    saveFile(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }), fileName('docx'));
    remember(); $('dlMsg').textContent = 'ดาวน์โหลดแล้ว: ' + fileName('docx');
  } catch (e) { console.error(e); $('dlMsg').textContent = 'สร้างไฟล์ไม่สำเร็จ: ' + (e.message || e); }
  finally { btn.disabled = false; }
});
$('pdf').addEventListener('click', () => {
  $('printArea').innerHTML = pageHTML(); numberSheets($('printArea'), S.sheets || 1);
  const t = document.title; document.title = fileName('pdf').replace(/\.pdf$/, '');
  remember();
  $('dlMsg').textContent = 'บันทึกเป็นไฟล์: ในช่อง "ปลายทาง/เครื่องพิมพ์" เลือก Save as PDF หรือ Microsoft Print to PDF';
  setTimeout(() => { window.print(); document.title = t; }, 60);
});

show(1);
})();
