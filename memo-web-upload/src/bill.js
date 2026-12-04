/*
 * Bill reader: text of a bill (from OCR of a photo/screenshot, or the text layer of a PDF)
 * -> items, discount, VAT, total, shop, bill no., date — then checks the numbers against each other.
 *
 * OCR drops labels and misreads digits, so the arithmetic decides, not the labels:
 *   items add up to the subtotal · subtotal − discount = net · net × 7% = VAT · net + VAT = total.
 * Works in the browser (window.Bill) and in Node (require) for tests.
 */
const Bill = (() => {
  // ---------- text clean-up ----------
  // Thai fonts in PDFs often store shifted tone marks and vowels in the private-use area
  const PUA = { '\uf700': 'ฐ', '\uf701': 'ิ', '\uf702': 'ี', '\uf703': 'ึ', '\uf704': 'ื', '\uf705': '่', '\uf706': '้', '\uf707': '๊', '\uf708': '๋', '\uf709': '์',
    '\uf70a': '่', '\uf70b': '้', '\uf70c': '๊', '\uf70d': '๋', '\uf70e': '์', '\uf70f': 'ญ', '\uf710': 'ั', '\uf711': 'ํ', '\uf712': '็',
    '\uf713': '่', '\uf714': '้', '\uf715': '๊', '\uf716': '๋', '\uf717': '์', '\uf718': 'ุ', '\uf719': 'ู', '\uf71a': 'ฺ' };
  function normalize(text) {
    return String(text || '').replace(/[\uf700-\uf71a]/g, c => PUA[c] || '')
      .replace(/ํา/g, 'ำ')                                        // ํ + า -> ำ
      .replace(/(\d)\.\s(\d{2})(?![\d,.])/g, '$1.$2')                  // "350. 00" -> "350.00"
      .replace(/(?<![\d,.])(\d{1,3}),(\d{2})(?![\d,.])/g, '$1.$2')       // "19,72" -> "19.72" (a comma for the decimal point)
      .replace(/ั([ก-ฮ])([่-๋])/g, 'ั$2$1')                    // tone mark after the final consonant: ตัง้ -> ตั้ง
      .replace(/(\d)[Oo](?=[\d,.])/g, '$10').replace(/([\d,.])[Oo](?=\d)/g, '$10') // letter O inside a number
      .replace(/(\d)[lI](?=[\d,.])/g, '$11').replace(/([\d,.])[lI](?=\d)/g, '$11')
      .replace(/(\d{1,3}(?:[,.]\d{3})+)\s(\d{2})(?!\d)/g, '$1.$2')                // "7.950 00" -> "7.950.00"
      .replace(/(?<![\d.,])(\d{1,3})\s(\d{3}[.,]\d{2})(?!\d)/g, (m, a, b, i, s) => /\d\s*$/.test(s.slice(0, i)) ? m : a + ',' + b); // "10 500.00" -> "10,500.00"
  }
  const lineList = text => normalize(text).split(/\r?\n/).map(l => l.replace(/\s+$/, '')).filter(l => l.trim());

  // ---------- numbers ----------
  // money always has satang: 1,234.00 / 1.234,00 / 7.950.00 (a dot read for the comma)
  const MONEY = /[$฿]?\d{1,3}(?:[,.]\d{3})*[.,]\d{2}(?!\d)|[$฿]?\d+[.,]\d{2}(?!\d)/g;
  function toNumber(raw) {
    const s = String(raw).replace(/[$฿\s]/g, '');
    const m = s.match(/^(\d{1,3}(?:[.,]\d{3})+)(?:[.,](\d{1,2}))?$/);
    if (m) return parseFloat(m[1].replace(/[.,]/g, '') + (m[2] ? '.' + m[2] : ''));
    return parseFloat(s.replace(',', '.'));
  }
  const moneyIn = l => [...l.matchAll(MONEY)].map(m => ({ at: m.index, raw: m[0], v: toNumber(m[0]) })).filter(t => t.v > 0 && t.v < 1e9);
  const r2 = v => Math.round(v * 100) / 100;
  const near = (a, b, tol) => a != null && b != null && Math.abs(a - b) <= (tol != null ? tol : Math.max(0.011, Math.abs(b) * 0.00002));

  // ---------- labels ----------
  const K = {
    afterDisc: /หลัง\s*หัก|after\s*disc/i,
    discount: /ส่วน\s*\S{0,2}\s*ด|discount|coupon|โค้ด/i,
    vat: /ภาษี\s*มูล|\bvat\b|ภาษี|\btax\b/i,
    total: /ทั้ง\s*สิ้น|ทัง\s*สิน|สุทธิ|ยอดชำระ|ชำระ|grand|total|amount\s*due|ยอดรวม|รวมทั้งหมด/i,
    subtotal: /^\s*รวม(?=\s*[:\-]?\s*[\d$฿])|รวม\s*เงิน|sub\s*-?\s*total|รวม\s*ราคา|ราคา|มูลค่า|usage|credits|ค่าบริการ/i,
    head: /รายการ|description|\bitems?\b|สินค้า|แ[พฟ]็?[กค]เ[กค][จง]|package|\bqty\b|ราคา\s*\/?\s*หน่วย|unit\s*price/i,
    stop: /^s\/?n|serial|หมายเหตุ|remark|เงื่อนไข|signature|ลงชื่อ|ผู้รับ|ผู้จ่าย/i,
  };
  const labelOf = l => K.afterDisc.test(l) ? 'net' : K.discount.test(l) ? 'discount' : K.vat.test(l) ? 'vat' : K.total.test(l) ? 'total' : K.subtotal.test(l) ? 'subtotal' : '';

  // ---------- item rows ----------
  function cleanName(t) {
    return t.replace(/[|“”"’'_=~\[\]{}]+/g, ' ')
      .replace(/^\s*\d{1,3}\s+(?=\S)/, '')                                // row number
      .replace(/^\s*(?:[A-Z]{1,4}[0-9OQ]{2,}[\w-]*|\d{4,}|[A-Z0-9]{1,5}\s?[-–]\s?\d{2,}[\w-]*)\s+/i, '') // product code
      .replace(/\s+(?:\d{1,4}(?:[.,]\d+)?|ea|pcs|ชิ้น|เครื่อง|ชุด|อัน|ตัว|กล่อง|แพ็ค|x)\s*$/i, '')       // qty / unit left at the end
      .replace(/\s+(?:ea|pcs|ชิ้น|เครื่อง|ชุด|อัน|ตัว|กล่อง)\s*$/i, '')
      .replace(/\s+[a-z]\s*$/i, '').replace(/^(?:[a-z]{1,2}\s*[.,:;]?\s+)+(?=[A-Z0-9ก-๙])/, '').replace(/^\s*[A-Z]\s+(?=[A-Za-z]{3})/, '').replace(/\s[A-Z]\s(?=[A-Z][a-z])/g, ' ')
      .replace(/^[^A-Za-z0-9ก-๙(]+/, '').replace(/[^A-Za-z0-9ก-๙)]+$/, '').replace(/\s{2,}/g, ' ').trim();
  }
  const letters = t => (t.match(/[A-Za-zก-๙]/g) || []).length;
  // OCR noise read from a ruling line or a stamp: Thai letters glued to digits ("แพลชเตรท0907", ".7ฏ7ท"), or a word with no vowel/letters at all
  const junky = t => t.split(/\s+/).some(w => /[ก-ฮ][0-9]|[0-9][ก-ฮ]|^[.,\-]\d/.test(w));

  /** one table row -> { name, qty, unit, amount } or null */
  function row(l) {
    const toks = moneyIn(l); if (!toks.length) return null;
    const last = toks[toks.length - 1];
    const unitTok = toks.length >= 2 ? toks[toks.length - 2] : null;
    // quantity: a number before the unit price ("1.00", "100.00", "2", "100|")
    let qty = null, nameEnd = toks[0].at;
    if (toks.length >= 3) qty = toks[0].v;
    const before = l.slice(0, nameEnd);
    const qm = before.match(/(?<![\d.,])(\d{1,5})(?:[.,]\d{1,3})?\s*\|?\s*(?:ea|pcs|ชิ้น|เครื่อง|ชุด|อัน|ตัว|กล่อง|x)?\s*\|?\s*$/i);
    if (qty == null && qm && qm.index > 0) { qty = +qm[1]; nameEnd = qm.index; }
    const name = cleanName(l.slice(0, nameEnd));
    if (letters(name) < 2) return null;
    let amount = last.v, unit = unitTok ? unitTok.v : null, fixed = false;
    if (unit != null) {
      const mid = l.slice(unitTok.at + unitTok.raw.length, last.at).match(/(?<![\d.,])\d+(?:\.\d+)?(?![\d.,%])/);
      const disc = mid ? +mid[0] : 0;
      const want = q => r2(q * unit - disc);
      if (qty == null || !near(want(qty), amount)) {
        const q2 = (amount + disc) / unit;
        if (Math.abs(q2 - Math.round(q2)) < 0.001 && Math.round(q2) >= 1) qty = Math.round(q2);               // "100" read for 1.00
        else if (qty != null && String(Math.round(want(qty) * 100)).endsWith(String(Math.round(amount * 100)))) { amount = want(qty); fixed = true; } // a lost leading digit
      }
    }
    if (!(qty >= 1) || qty > 1e6) qty = 1;
    return { name, qty: Math.round(qty * 1000) / 1000, unit, amount, ...(fixed ? { fixed } : {}) };
  }

  function findItems(lines) {
    const head = lines.findIndex(l => K.head.test(l) && !moneyIn(l).length);
    const out = []; let lastRow = -1, pendingName = '';
    for (let i = head >= 0 ? head + 1 : 0; i < lines.length; i++) {
      const l = lines[i], money = moneyIn(l);
      // inside the table only real summary words end it ("ค่าบริการติดตั้ง" is an item, "รวมเงิน" is not)
      const lab0 = labelOf(l), lab = lab0 === 'subtotal' && !/^\s*รวม(?=\s*[:\-]?\s*[\d$฿])|รวม\s*เงิน|sub\s*-?\s*total|รวม\s*ราคา|ราคา\s*(?:ก่อน|รวม)|มูลค่า\s*(?:ก่อน|รวม|สินค้า)/i.test(l) ? '' : lab0;
      if (out.length && (lab || K.stop.test(l.trim()))) break;
      if (!out.length && lab && money.length) { if (head >= 0) break; else continue; }
      if (!money.length) {
        // a wrapped name: before a row (rare) or after it (usual)
        const t = cleanName(l);
        if (out.length && i === lastRow + 1 && letters(t) >= 4 && !junky(t) && !/^s\/?n|serial/i.test(l.trim()) && !out[out.length - 1].wrapped) { out[out.length - 1].name += ' ' + t; out[out.length - 1].wrapped = true; lastRow = i; }
        else if (!out.length && head >= 0 && letters(t) >= 6 && !K.head.test(l)) pendingName = pendingName || t;
        continue;
      }
      const r = row(l);
      const tableLike = money.length >= 2 || head >= 0 || /^\s*\d{1,3}\s+\S|^\s*[A-Z0-9]{1,5}[-–]?\d{2,}/i.test(l);
      if (r && tableLike && !lab) { out.push(r); lastRow = i; }
      else if (out.length) break;
    }
    for (const it of out) delete it.wrapped;
    if (out.length < 2) { const pos = slipItems(lines); if (pos.items.length >= 3) return pos; }   // (a 'header' found late is just a footer line)
    if (!out.length && !pendingName) for (let i = 0; i < lines.length; i++) {
      const l = lines[i], t = moneyIn(l); if (t.length !== 1 || labelOf(l) === 'total' || labelOf(l) === 'vat' || labelOf(l) === 'discount' || DATEISH.test(l)) continue;
      const name = cleanName(l.slice(0, t[0].at)); if (letters(name) < 4 || name.split(/\s+/).length > 6) continue;
      out.push({ name, qty: 1, unit: t[0].v, amount: t[0].v }); lastRow = i; break;
    }
    if (!out.length && pendingName) out.push({ name: pendingName, qty: 1, unit: null, amount: null });
    return { items: out, end: lastRow };
  }

  /** a till slip: each item is "<code> name   75.00", sometimes followed by "2.000@ 15.50/PCS"; the list ends at Total */
  const QTYLINE = /^\s*(\d{1,4}(?:[.,]\d{1,3})?)\s*[@๑8&]\s*(\d{1,6}[.,]\d{2})\s*\/?\s*(?:pcs|ea|ชิ้น|kg|กก|unit|อัน|ห่อ|ขวด)?\s*$/i;
  function slipItems(lines) {
    const out = []; let end = -1, seen = 0;
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i].replace(/(\d+[.,]\d{2})\d\s*$/, '$1');            // "10.006": a stray mark after the satang
      const lab = labelOf(l);
      if (out.length && (lab === 'total' || lab === 'subtotal' || lab === 'vat' || lab === 'discount' || K.stop.test(l.trim()))) break;
      const q = l.match(QTYLINE);
      if (q && out.length && end === i - 1) {
        const it = out[out.length - 1], qty = +q[1].replace(',', '.'), unit = toNumber(q[2]);
        if (qty > 0 && near(r2(qty * unit), it.amount, 0.02)) { it.qty = qty; it.unit = unit; }
        end = i; continue;
      }
      const t = moneyIn(l); if (t.length !== 1 || lab || DATEISH.test(l)) continue;
      if (l.slice(t[0].at + t[0].raw.length).trim().length > 3) continue;   // the amount sits at the end of the line
      const name = cleanName(l.slice(0, t[0].at)
        .replace(/^\s*\d{0,2}\s*[A-Za-zก-ฮ"'”“]{0,2}\s*#\s*/, '')       // "P#", "1A#", "ก#"
        .replace(/^\s*\d{1,2}\s*[A-Za-zก-ฮ"'”“](?=\s)/, '')               // "1P ", "1A ", "1ค "
        .replace(/^\s*[A-Za-zก-ฮ]\s+(?=[A-Z]{2})/, ''));                   // "A HB …"
      if (letters(name) < 3) continue;
      out.push({ name, qty: 1, unit: t[0].v, amount: t[0].v }); end = i; seen++;
    }
    return { items: out, end };
  }

  // ---------- money after the items, with whatever label survived ----------
  const DATEISH = /\d{1,2}\s*[\/.-]\s*\d{1,2}\s*[\/.-]\s*\d{2,4}|\d{1,2}:\d{2}/;
  function summaryAmounts(lines, from) {
    const out = [];
    for (let i = Math.max(0, from + 1); i < lines.length; i++) {
      const l = lines[i]; if (DATEISH.test(l) && !moneyIn(l).length) continue;
      const lab = labelOf(l);
      let toks = moneyIn(l);
      if (!toks.length && (lab || /\d\s*(?:บาท|un|thb|฿|บ\.)/i.test(l))) // "1.500 บาท", "105 บาท": no satang
        toks = [...l.matchAll(/(?<![\d.,])(\d{1,3}(?:[,.]\d{3})+|\d{1,7})(?![\d.,])\s*(?:บาท|un|thb|฿|บ\.)?/gi)].filter(m => !/%/.test(l.slice(m.index + m[0].length, m.index + m[0].length + 2)))
          .map(m => ({ v: toNumber(m[1]) })).filter(t => t.v > 0);
      if (!toks.length) continue;
      // a percent next to VAT/discount ("7%", "2%") is not an amount
      out.push({ v: toks[toks.length - 1].v, label: lab, line: i });
    }
    return out;
  }

  /** decide subtotal / discount / net / VAT / total so the arithmetic holds */
  function reconcile(items, amts) {
    const priced = items.filter(x => x.amount > 0);
    const S = priced.length ? r2(priced.reduce((a, x) => a + x.amount, 0)) : null;
    const vals = amts.map(a => a.v);
    const has = v => vals.some(x => near(x, v));
    const lab = k => amts.filter(a => a.label === k).map(a => a.v);
    const checks = [];
    let sub = S, D = null, N = null, V = null, T = null, mode = 'none';

    // subtotal: the items' sum, or a labelled/first amount when no prices were read
    if (sub == null) sub = lab('subtotal')[0] || null;
    if (S != null && has(S)) checks.push('items');

    // discount and net
    const dl = lab('discount').filter(d => sub == null || d < sub);
    const nl = lab('net');
    if (sub != null) {
      if (nl.length && nl[0] < sub) { N = nl[0]; D = r2(sub - N); if (dl.some(d => near(d, D))) checks.push('discount'); }
      else if (dl.length) { D = dl[dl.length - 1]; N = r2(sub - D); if (has(N)) checks.push('discount'); }
      else {
        // an unlabelled discount: some x and (sub − x) both on the bill, followed by VAT on (sub − x)
        for (const x of vals) { if (x >= sub || near(x, sub)) continue; const n = r2(sub - x); if (has(n) && (has(r2(n * 0.07)) || has(r2(n * 1.07)))) { D = x; N = n; checks.push('discount'); break; } }
        if (N == null) N = sub;
      }
    }

    // VAT and total
    if (N != null) {
      const v7 = r2(N * 0.07);
      const tv = vals.find(x => near(x, r2(N + v7), 0.02));
      if (has(v7) || tv != null) { mode = 'add'; V = v7; T = r2(N + v7); checks.push(has(v7) ? 'vat' : 'vat-inferred'); if (tv != null) checks.push('total'); }
      else {
        const vi = r2(N * 7 / 107);
        if (vals.some(x => near(x, vi, 0.02)) || lab('vat').some(x => near(x, vi, 0.02))) { mode = 'included'; V = vi; T = N; checks.push('vat'); if (has(T) || S === T) checks.push('total'); }
        else {
          T = N; mode = 'none';
          const tl = lab('total');
          if (tl.length && !near(tl[tl.length - 1], N)) {
            // the total says something else: trust it only if it is the biggest, sensible number
            const t = tl[tl.length - 1];
            if (S == null || t > N * 0.5) { T = t; checks.push('total-label'); }
          } else if (has(N) || S != null) checks.push('total');
        }
      }
    } else if (vals.length) {
      // no items, no subtotal: a pair (x, x × 1.07) or the labelled / biggest amount
      for (const x of vals) if (has(r2(x * 1.07))) { N = x; V = r2(x * 0.07); T = r2(x * 1.07); mode = 'add'; sub = x; checks.push('vat', 'total'); break; }
      if (T == null) { T = (lab('total').slice(-1)[0]) || Math.max(...vals); N = sub = T; mode = 'none'; checks.push('single'); }
    }
    if (items.length === 1 && !(items[0].amount > 0) && sub != null) { items[0].amount = sub; items[0].unit = sub; }
    const score = new Set(checks).size + (S != null ? 1 : 0);
    return { subtotal: sub, discount: D, net: N, vat: V, vatMode: mode, total: T, checks: [...new Set(checks)], score };
  }

  // ---------- shop, bill no., date ----------
  const OURS = /แอด\S*[วา]\S*น|แฉด\S*|advanced|\bascg?\b|เพ[อล]\S*[ซฆพ]\S*เน|personnel/i; // the buyer, not the shop (customise: the group's companies)
  const BUYER = /^(?:\S{0,4}\s*)?(?:ชื่อ|ซื่อ|ซือ|ลูกค้า|ที่อยู่|ขอ\s*:|ผู้ซื้อ|bill\s*to|customer|sold\s*to|ship\s*to|fo\s*:)/i;
  function vendor(lines) {
    for (const l of lines.slice(0, 12)) {
      if (BUYER.test(l.trim()) || OURS.test(l)) continue;
      let m = l.match(/(บริษัท|ห้างหุ้นส่วน|หจก\.?|บจก\.?|ร้าน)\s*\S.*/);
      if (m) return m[0].replace(/[|"“”'’]/g, '').replace(/\s{2,}.*$/, '').trim();
      m = l.match(/[A-Z][\w&.,'-]*(?:\s+[\w&.,'-]+){0,5}\s+(?:Co\.?,?\s*Ltd\.?|Company\s+Limited|Inc\.?|PBC|LLC|Corp(?:oration)?\.?|Limited)/);
      if (m) return m[0].trim();
    }
    const first = (lines[0] || '').trim();   // till slips start with the shop's name ("MBC SAWAENGHA")
    if (first && !/\d/.test(first) && letters(first) >= 4 && first.split(/\s+/).length <= 5 && !labelOf(first) && !/receipt|invoice|ใบเสร็จ|ใบกำกับ|tax/i.test(first)) return first;
    return '';
  }
  function billNo(lines) {
    for (const l of lines) {
      if (!/บิล|ใบเสร็จ|ใบกำกับ|ใบส่ง|invoice|receipt|เลขท|order\s*(?:no|#)|\bno\.?\s*[:#]/i.test(l)) continue;
      if (/tax\s*id|ผู้เสียภาษี|โทร|tel|fax|phone|สำนักงาน|สานัก|ถนน/i.test(l)) continue;
      const m = l.match(/(?:เลขท\S*|no\.?|#|number|นที่)\s*[|:：.#]?\s*[@©®]?([A-Z0-9][A-Z0-9\-\/ ]{3,}[A-Z0-9])/i);
      if (!m) continue;
      const v = m[1].replace(/\s/g, '');
      if (/\d/.test(v) && v.length >= 5) return v.toUpperCase();
    }
    return '';
  }
  const TH_ABBR = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  const TH_FULL = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
  const EN = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  function iso(y, m, d) {
    if (y < 100) y += y >= 50 ? 2500 : 2000; // '66 = 2566 (B.E.), '26 = 2026
    if (y > 2400) y -= 543;
    if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31 && y >= 1990 && y <= 2100)) return '';
    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }
  function datesIn(l) {
    const out = [];
    for (const m of l.matchAll(/(?<!\d)(\d{1,2})\s*[\/.-]\s*(\d{1,2})\s*[\/.\-'|]\s*(\d{4})(?!\d)/g)) out.push(iso(+m[3], +m[2], +m[1]) || iso(+m[3], +m[1], +m[2])); // 08-16-2015: month first
    if (!out.length) { const m = l.match(/(?<!\d)(\d{2})(\d{2})\s*[\/|]?\s*(\d{4})(?!\d)/); if (m) out.push(iso(+m[3], +m[2], +m[1])); }
    for (let k = 0; k < 12; k++) {
      const re = new RegExp(`(\\d{1,2})\\s*(?:${TH_FULL[k]}|${TH_ABBR[k].replace(/\./g, '\\.?\\s?')})\\s*(\\d{4})`, 'g');
      for (const m of l.matchAll(re)) out.push(iso(+m[2], k + 1, +m[1]));
    }
    const m = l.match(/(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,?\s+(\d{4})/i) || l.match(/(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})/i);
    if (m) { const en = isNaN(+m[1]); out.push(iso(+m[3], EN.indexOf((en ? m[1] : m[2]).slice(0, 3).toLowerCase()) + 1, +(en ? m[2] : m[1]))); }
    return out.filter(Boolean);
  }
  /** the bill's date: "วันที่" lines count most, other dates (due, order, delivery) least; repeated dates win ties */
  function billDate(lines) {
    const w = {}, first = {};
    lines.forEach((l, i) => {
      const ds = datesIn(l); if (!ds.length) return;
      const weight = /ลง\s*วัน|กำหนด|ครบ|due|ส่ง|expire|หมดอายุ/i.test(l) ? 0.4 : /วันที่|วันท|date/i.test(l) ? 3 : 1;
      for (const d of ds) { w[d] = (w[d] || 0) + weight; if (!(d in first)) first[d] = i; }
    });
    const ds = Object.keys(w); if (!ds.length) return { d: '', w: 0 };
    const d = ds.sort((a, b) => w[b] - w[a] || first[a] - first[b])[0]; return { d, w: w[d] };
  }

  /** the whole bill from one text */
  function unglueQty(items, amts) {
    const priced = items.filter(x => x.amount > 0); if (!priced.length) return;
    const S = r2(priced.reduce((a, x) => a + x.amount, 0));
    const sums = amts.filter(a => a.label !== 'vat' && a.label !== 'discount').map(a => a.v);
    if (sums.some(v => near(v, S))) return;
    for (const it of priced) {
      const k = Math.floor(it.amount / 1000), rest = r2(it.amount - k * 1000);
      if (it.qty === 1 && k >= 1 && k <= 999 && rest >= 100 && sums.some(v => near(v, r2(S - k * 1000)))) { it.qty = k; it.amount = rest; it.fixed = true; return; }
    }
  }
  function read(text) {
    const lines = lineList(text);
    const { items, end } = findItems(lines);
    const amts = summaryAmounts(lines, end >= 0 ? end : -1);
    unglueQty(items, amts);
    const money = reconcile(items, amts);
    const usd = /\$\s?\d{1,3}(?:,\d{3})*\.\d{2}|\busd\b/i.test(text) && !/บาท|thb|฿/i.test(text);
    const out = { items, ...money, currency: usd ? 'USD' : 'THB', vendor: vendor(lines), billNo: billNo(lines), billDate: '' };
    const bd = billDate(lines); out.billDate = bd.d; out.billDateW = bd.w;
    out.score = money.score + (out.vendor ? 1 : 0) + (out.billNo ? 1 : 0) + (out.billDate ? 1 : 0) + Math.min(items.filter(i => i.name).length, 3) * 0.5;
    return out;
  }

  const nameScore = n => letters(n) - 3 * (n.match(/(?:^|\s)\S(?=\s|$)/g) || []).length - 2 * (n.match(/[^\w\sก-๙().,/+-]/g) || []).length;
  /** several readings of the same bill (e.g. two OCR passes): keep the best money, vote on the rest */
  function mergeAll(list) {
    list = list.filter(Boolean); if (!list.length) return null;
    const best = list.slice().sort((a, b) => b.score - a.score)[0];
    const out = { ...best, items: best.items.map(x => ({ ...x })) };
    for (const k of ['vendor', 'billNo', 'billDate']) {
      const votes = {}; list.forEach(r => { if (r[k]) votes[r[k]] = (votes[r[k]] || 0) + (k === 'billDate' ? r.billDateW || 1 : 1) + (r === best ? 0.5 : 0); });
      const top = Object.keys(votes).sort((a, b) => votes[b] - votes[a])[0]; out[k] = top || '';
    }
    // same rows in another reading: take the cleaner name for each
    for (const r of list) if (r !== best && r.items.length === out.items.length)
      r.items.forEach((x, i) => { if (near(x.amount || 0, out.items[i].amount || 0) && nameScore(x.name) > nameScore(out.items[i].name)) out.items[i].name = x.name; });
    if (!out.items.length) { const o = list.find(r => r.items.length); if (o) out.items = o.items; }
    return out;
  }
  const merge = (a, b) => mergeAll([a, b]);
  /** good enough to skip a second OCR pass: rows read, numbers agree, shop and date found */
  const solid = r => !!r && r.items.length > 0 && r.items.every(i => i.amount > 0 && !/^\d/.test(i.name) && nameScore(i.name) >= 3) && r.checks.some(c => /^(items|vat|vat-inferred|discount)$/.test(c)) && !!r.vendor && !!r.billDate;

  /** a PDF's text items (pdf.js getTextContent) -> lines in reading order */
  function pdfLines(items) {
    const rows = [];
    for (const it of items) {
      if (!it.str || !it.str.trim()) continue;
      const y = it.transform[5], x = it.transform[4];
      let r = rows.find(r => Math.abs(r.y - y) < Math.max(2, (it.height || 10) * 0.45));
      if (!r) rows.push(r = { y, parts: [] });
      r.parts.push({ x, w: it.width || 0, h: it.height || 10, s: it.str });
    }
    rows.sort((a, b) => b.y - a.y);
    return rows.map(r => { r.parts.sort((a, b) => a.x - b.x); let s = '', end = null; for (const p of r.parts) { if (end != null) { const gap = p.x - end; s += gap > p.h * 1.2 ? '   ' : gap > p.h * 0.15 && !/\s$/.test(s) ? ' ' : ''; } s += p.s; end = p.x + p.w; } /* wide gap = next column */ return s; }).join('\n');
  }

  return { read, merge, mergeAll, solid, pdfLines, toNumber, normalize };
})();
if (typeof module !== 'undefined') module.exports = Bill;
