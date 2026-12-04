/* Memo filler for the "Classic Refined" template: template .docx (with @@TOKENS@@) + data -> filled .docx bytes. Needs JSZip. */
const MemoFill = (() => {
  const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const DIGITS = ['ศูนย์', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า'];
  const PLACES = ['', 'สิบ', 'ร้อย', 'พัน', 'หมื่น', 'แสน'];
  function readInt(n) {
    n = n.replace(/^0+/, '');
    if (!n) return '';
    if (n.length > 6) { const lo = n.slice(-6).replace(/^0+/, ''); return readInt(n.slice(0, -6)) + 'ล้าน' + (lo === '1' ? 'เอ็ด' : readInt(lo)); }
    let out = '';
    const len = n.length;
    for (let i = 0; i < len; i++) {
      const d = +n[i], place = len - i - 1;
      if (!d) continue;
      if (place === 1 && d === 1) out += 'สิบ';
      else if (place === 1 && d === 2) out += 'ยี่สิบ';
      else if (place === 0 && d === 1 && len > 1 && n.slice(0, -1).replace(/0/g, '') !== '') out += 'เอ็ด';
      else out += DIGITS[d] + PLACES[place];
    }
    return out;
  }
  /** 1605 -> "หนึ่งพันหกร้อยห้าบาท" (+ "ถ้วน" when asked), 3398.2 -> "สามพันสามร้อยเก้าสิบแปดบาทยี่สิบสตางค์" */
  function bahtText(v, thuan) {
    const x = Math.round(Math.abs(+v || 0) * 100);
    const baht = String(Math.floor(x / 100)), satang = x % 100;
    let s = baht === '0' ? (satang ? '' : 'ศูนย์บาท') : readInt(baht) + 'บาท';
    if (satang) s += readInt(String(satang)) + 'สตางค์';
    else if (thuan) s += 'ถ้วน';
    return s;
  }
  const money = v => (+v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const TH_MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
  function thaiDate(iso) {
    const [y, m, d] = String(iso).split('-').map(Number);
    if (!y || !m || !d) return '';
    return `${d} ${TH_MONTHS[m - 1]} ${y + 543}`;
  }

  /** vatMode: 'none' | 'add' | 'included' */
  function totals({ amount, currency, rate, vatMode }) {
    const a = +amount || 0;
    const thb = currency === 'USD' ? Math.round(a * (+rate || 0) * 100) / 100 : a;
    let net = thb, vat = 0, total = thb;
    if (vatMode === 'add') { vat = Math.round(thb * 7) / 100; total = Math.round((thb + vat) * 100) / 100; }
    if (vatMode === 'included') { net = Math.round(thb / 1.07 * 100) / 100; vat = Math.round((thb - net) * 100) / 100; total = thb; }
    return { net, vat, total, usd: currency === 'USD' ? a : null };
  }
  /** The words line under the amount table. */
  function amountWords(f) {
    const t = totals(f);
    return bahtText(t.total, true) + (t.usd != null ? ` · $${money(t.usd)} × ${f.rate}` : '');
  }

  /** Body text; the amounts themselves go in the table below it. */
  function bodyText(f) {
    const parts = [`ขอเบิกค่าซื้อ ${f.item || '...'}`];
    if (f.project) parts.push(`สำหรับโปรเจกต์ ${f.project}`);
    parts.push(`ในการทำงานของฝ่าย ${f.dept || 'Development'}`);
    if (f.purpose) parts.push(f.purpose);
    if (f.via) parts.push(`ผ่านทาง ${f.via}`);
    if (f.vendor) parts.push(`ซึ่งซื้อจาก${f.vendor}`);
    if (f.billNo || f.billDate) parts.push('ตามบิล' + [f.billNo ? `เลขที่ ${f.billNo}` : '', f.billDate ? `ลงวันที่ ${thaiDate(f.billDate)}` : ''].filter(Boolean).join(' '));
    if (f.gross > 0 && f.discount > 0 && f.gross > f.discount) {
      const u = f.currency === 'USD' ? 'USD' : 'บาท';
      parts.push(`(ราคา ${money(f.gross)} ${u} หักส่วนลด ${money(f.discount)} ${u})`);
    }
    parts.push('ตามรายละเอียดค่าใช้จ่ายดังนี้');
    let s = parts.join(' ');
    if (f.extra) s += '\n' + f.extra;
    return s;
  }

  // bounds of the element <tag> that contains position i
  function around(x, i, tag) {
    const a = Math.max(x.lastIndexOf(`<${tag}>`, i), x.lastIndexOf(`<${tag} `, i));
    const b = x.indexOf(`</${tag}>`, i) + tag.length + 3;
    return [a, b];
  }
  function removeAround(x, token, tag) {
    const i = x.indexOf(token); if (i < 0) return x;
    const [a, b] = around(x, i, tag); return x.slice(0, a) + x.slice(b);
  }
  const symRun = on => `<w:r><w:rPr><w:rFonts w:ascii="Segoe UI Symbol" w:hAnsi="Segoe UI Symbol" w:cs="Segoe UI Symbol" w:eastAsia="Segoe UI Symbol"/><w:color w:val="${on ? '0D29DC' : '1C2340'}"/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr><w:t>${on ? '\u2611' : '\u2610'}</w:t></w:r>`;

  const RPR = (o = {}) => `<w:rPr><w:rFonts w:ascii="Leelawadee UI" w:cs="Leelawadee UI" w:eastAsia="Leelawadee UI" w:hAnsi="Leelawadee UI"/>${o.bold ? '<w:b/><w:bCs/>' : ''}<w:color w:val="${o.color || '1C2340'}"/><w:sz w:val="${o.sz || 21}"/><w:szCs w:val="${o.sz || 21}"/></w:rPr>`;
  const B4 = c => `<w:top w:val="single" w:color="${c}" w:sz="4"/><w:left w:val="single" w:color="${c}" w:sz="4"/><w:bottom w:val="single" w:color="${c}" w:sz="4"/><w:right w:val="single" w:color="${c}" w:sz="4"/>`;
  function tcell(text, w, { align = 'left', fill, bold, color } = {}) {
    return `<w:tc><w:tcPr><w:tcW w:type="dxa" w:w="${w}"/><w:tcBorders>${B4('B9C1D6')}</w:tcBorders>${fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>` : ''}<w:tcMar><w:top w:type="dxa" w:w="40"/><w:left w:type="dxa" w:w="120"/><w:bottom w:type="dxa" w:w="40"/><w:right w:type="dxa" w:w="120"/></w:tcMar><w:vAlign w:val="center"/></w:tcPr><w:p><w:pPr><w:spacing w:after="0" w:before="0"/><w:jc w:val="${align}"/></w:pPr><w:r>${RPR({ bold, color })}<w:t xml:space="preserve">${esc(text)}</w:t></w:r></w:p></w:tc>`;
  }
  /** table of purchased items: ลำดับ | รายการ | จำนวน | จำนวนเงิน — full text width (9906 twips) */
  function itemsTable(list) {
    const W = [800, 6206, 1000, 1900];
    const head = ['ลำดับ', 'รายการ', 'จำนวน', 'จำนวนเงิน'].map((t, k) => tcell(t, W[k], { align: 'center', fill: 'F3F5FA', bold: true, color: '0B1338' })).join('');
    const rows = list.map((it, n) => `<w:tr><w:trPr><w:cantSplit/></w:trPr>${tcell(String(n + 1), W[0], { align: 'center' })}${tcell(it.name, W[1])}${tcell(String(it.qty || 1), W[2], { align: 'center' })}${tcell(it.amount ? money(it.amount) : '', W[3], { align: 'right' })}</w:tr>`).join('');
    return `<w:tbl><w:tblPr><w:tblW w:type="dxa" w:w="9906"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${W.map(w => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid><w:tr><w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>${head}</w:tr>${rows}</w:tbl><w:p><w:pPr><w:spacing w:after="0" w:before="0"/></w:pPr></w:p>`;
  }

  /**
   * d: { dateText, to, from, docNo, subject, attach, body, purposes[], reqName, reqTitle, signName, signTitle,
   *      apName, apTitle, items: [{ name, qty, amount }], letterhead: 'ascg'|'iservice'|'asc'|'ais'|'apns'|'aac'|'t1j', footName, amt: { net, vat, total, words, showVat } }
   * evidence: { bytes (PNG), w, h } | null ; assets: { header: jpeg bytes for the chosen letterhead }
   */
  async function fill(JSZip, templateBytes, meta, d, evidence, assets) {
    const zip = await JSZip.loadAsync(templateBytes);
    let x = await zip.file('word/document.xml').async('string');

    // letterhead + footer
    // any letterhead but the built-in ASCGroup one arrives as JPEG bytes in assets.header
    const hdr = assets && (assets.header || (d.letterhead === 'iservice' && assets.isvHeader));
    if (d.letterhead && d.letterhead !== 'ascg' && hdr) {
      zip.file('word/media/letterhead_isv.jpeg', hdr);
      zip.remove('word/media/letterhead.png');
      let hr = await zip.file('word/_rels/header1.xml.rels').async('string');
      zip.file('word/_rels/header1.xml.rels', hr.replace('Target="media/letterhead.png"', 'Target="media/letterhead_isv.jpeg"'));
    }
    let ft = await zip.file('word/footer1.xml').async('string');
    ft = ft.replace('@@FOOT@@', esc((d.footName || (d.letterhead === 'iservice' ? 'Advanced iService' : 'ASC Group')) + ' · บันทึกข้อความภายใน'));
    zip.file('word/footer1.xml', ft);

    // amounts: no VAT -> only the total row
    const a = d.amt || {};
    if (!a.showVat) { x = removeAround(x, '@@AMT_NET@@', 'w:tr'); x = removeAround(x, '@@AMT_VAT@@', 'w:tr'); }

    const simple = {
      DATE: d.dateText, TO: d.to, FROM: d.from, DOCNO: d.docNo || '', SUBJECT: d.subject, ATTACH: d.attach,
      REQ_NAME: d.reqName, REQ_TITLE: d.reqTitle, SIGN_NAME: d.signName, SIGN_TITLE: d.signTitle,
      AP_NAME: d.apName, AP_TITLE: d.apTitle,
      AMT_NET: money(a.net), AMT_VAT: money(a.vat), AMT_TOTAL: money(a.total), AMT_WORDS: a.words || '',
      EV_CAPTION: d.attach || 'เอกสารหลักฐานราคา',
    };
    for (const [k, v] of Object.entries(simple)) x = x.split(`@@${k}@@`).join(esc(v));

    // checkboxes -> Wingdings boxes
    for (const k of ['INFO', 'APPROVE', 'PROCESS', 'REQUEST']) {
      const i = x.indexOf(`@@CB_${k}@@`); if (i < 0) continue;
      const [ra, rb] = around(x, i, 'w:r');
      x = x.slice(0, ra) + symRun((d.purposes || []).includes(k)) + x.slice(rb);
    }

    // body: one paragraph per line (first-line indent comes from the paragraph style)
    {
      const i = x.indexOf('@@BODY@@'); const [pa, pb] = around(x, i, 'w:p');
      const para = x.slice(pa, pb);
      const lines = String(d.body || '').replace(/\r/g, '').split('\n').map(l => l.trim()).filter(Boolean);
      x = x.slice(0, pa) + (lines.length ? lines : ['']).map(l => para.replace('@@BODY@@', esc(l))).join('') + x.slice(pb);
    }

    // amount table: a wider number column so millions fit on one line (3300|1500 -> 2800|2000 twips)
    {
      const i = x.indexOf('<w:tbl><w:tblPr><w:tblW w:type="dxa" w:w="4800"/>');
      if (i > 0) { const j = x.indexOf('</w:tbl>', i); const t = x.slice(i, j).replace(/w:w="3300"/g, 'w:w="2800"').replace(/w:w="1500"/g, 'w:w="2000"'); x = x.slice(0, i) + t + x.slice(j); }
    }
    // more than one item: a table of them right under the body
    {
      const list = (d.items || []).filter(it => it && it.name);
      const i = x.indexOf('<w:tbl><w:tblPr><w:tblW w:type="dxa" w:w="4800"/>'); // the amount table
      if (list.length > 1 && i > 0) x = x.slice(0, i) + itemsTable(list) + x.slice(i);
    }

    // evidence picture on its own page, or no attachment page at all
    if (evidence && evidence.bytes) {
      const EMU = 914400, maxW = 6.4 * EMU, maxH = 8.6 * EMU;
      const sc = Math.min(maxW / evidence.w, maxH / evidence.h);
      const cx = Math.round(evidence.w * sc), cy = Math.round(evidence.h * sc);
      zip.file('word/media/evidence1.png', evidence.bytes);
      let rels = await zip.file('word/_rels/document.xml.rels').async('string');
      rels = rels.replace('</Relationships>', '<Relationship Id="rIdEv1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/evidence1.png"/></Relationships>');
      zip.file('word/_rels/document.xml.rels', rels);
      const pic = `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="950" name="Evidence" descr="เอกสารหลักฐาน"/><wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="950" name="evidence1.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdEv1"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
      const i = x.indexOf('@@EVIDENCE@@'); const [ra, rb] = around(x, i, 'w:r');
      x = x.slice(0, ra) + pic + x.slice(rb);
    } else {
      x = removeAround(x, 'เอกสารแนบ: ', 'w:p');
      x = removeAround(x, '@@EVIDENCE@@', 'w:p');
    }

    if (/@@[A-Z_]+@@/.test(x)) throw new Error('unfilled token ' + x.match(/@@[A-Z_]+@@/)[0]);
    zip.file('word/document.xml', x);
    // no folder entries: Word has refused such files when opened through cloud co-editing
    for (const n of Object.keys(zip.files)) if (zip.files[n].dir) delete zip.files[n];
    return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  }

  return { fill, bahtText, money, thaiDate, totals, amountWords, bodyText, esc };
})();
if (typeof module !== 'undefined') module.exports = MemoFill;
