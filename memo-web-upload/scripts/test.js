#!/usr/bin/env node
/** Quick checks without a browser: Thai baht words, VAT maths, reading bills (bill.js), and filling the Word template. */
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const JSZip = require('jszip');
const M = require('../src/fill.js');
const Bill = require('../src/bill.js');

let ok = 0;
const t = (name, fn) => Promise.resolve().then(fn).then(() => { ok++; console.log('  ✓ ' + name); })
  .catch(e => { console.error('  ✗ ' + name + '\n    ' + e.message); process.exitCode = 1; });

(async () => {
  console.log('fill.js');
  await t('baht words', () => {
    assert.strictEqual(M.bahtText(1605), 'หนึ่งพันหกร้อยห้าบาท');
    assert.strictEqual(M.bahtText(1605, true), 'หนึ่งพันหกร้อยห้าบาทถ้วน');
    assert.strictEqual(M.bahtText(3398.2), 'สามพันสามร้อยเก้าสิบแปดบาทยี่สิบสตางค์');
    assert.strictEqual(M.bahtText(101), 'หนึ่งร้อยเอ็ดบาท');
    assert.strictEqual(M.bahtText(21), 'ยี่สิบเอ็ดบาท');
    assert.strictEqual(M.bahtText(1000001), 'หนึ่งล้านเอ็ดบาท');
  });
  await t('VAT add / included / none / USD', () => {
    assert.deepStrictEqual(M.totals({ amount: 1500, currency: 'THB', vatMode: 'add' }), { net: 1500, vat: 105, total: 1605, usd: null });
    assert.deepStrictEqual(M.totals({ amount: 1070, currency: 'THB', vatMode: 'included' }), { net: 1000, vat: 70, total: 1070, usd: null });
    assert.deepStrictEqual(M.totals({ amount: 100, currency: 'USD', rate: 33.982, vatMode: 'none' }), { net: 3398.2, vat: 0, total: 3398.2, usd: 100 });
  });
  await t('Thai date', () => assert.strictEqual(M.thaiDate('2026-11-27'), '27 พฤศจิกายน 2569'));

  await t('several items become a table in Word', async () => {
    const tpl = fs.readFileSync(path.join(__dirname, '..', 'src', 'template', 'memo-template.docx'));
    const items = [{ name: 'เมาส์ Logitech M331', qty: 2, amount: 1180 }, { name: 'คีย์บอร์ด Keychron K2', qty: 1, amount: 2890 }];
    const out = await M.fill(JSZip, tpl, {}, { dateText: '3 ธันวาคม 2569', to: 'a', from: 'b', subject: 's', attach: 'x', body: 'b', purposes: ['APPROVE'],
      reqName: 'r', reqTitle: 't', signName: 's', signTitle: 't', apName: 'a', apTitle: 't', items, amt: { net: 4070, vat: 0, total: 4070, words: 'w', showVat: false } }, null, {});
    const x = await (await JSZip.loadAsync(out)).file('word/document.xml').async('string');
    assert.ok(x.includes('คีย์บอร์ด Keychron K2') && x.includes('2,890.00') && x.includes('ลำดับ'), 'items table missing');
    assert.ok(x.indexOf('คีย์บอร์ด') < x.indexOf('รวมทั้งสิ้น'), 'items table should sit above the totals');
  });

  console.log('bill.js — totals');
  const cases = [
    ['price + VAT = total', 'ราคาแพ็คเกจ 1.500 บาท\nVat (7%) 105 บาท\nรวมทั้งหมด 1,605 บาท', { subtotal: 1500, vat: 105, total: 1605, vatMode: 'add' }],
    ['English invoice with subtotal', 'Invoice #2026-114\nDate: 12/11/2026\nSubtotal 2,000.00\nVAT 7% 140.00\nTotal 2,140.00 THB', { subtotal: 2000, vat: 140, total: 2140, vatMode: 'add' }],
    ['letter O read for zero', 'ราคา 1,500 บาท\nVat (7%) 105 บาท\nรวมทั้งหมด 1,6O5 บาท', { subtotal: 1500, total: 1605 }],
    ['USD bill', 'Usage credits $100.00\nEstimated tax $0.00\nTotal due $100.00', { total: 100, currency: 'USD', vatMode: 'none' }],
    ['discount: price − discount = net', 'ราคา 10,500.00\nส่วนลด 2,550.00\nยอดเงินสุทธิ 7,950.00', { subtotal: 10500, discount: 2550, total: 7950 }],
  ];
  for (const [name, text, want] of cases) await t(name, () => {
    const r = Bill.read(text);
    for (const [k, v] of Object.entries(want)) assert.strictEqual(r[k], v, `${k}: got ${r[k]}, want ${v}`);
  });
  await t('shop receipt: items, shop, bill no., date; "3 450.00" is 3 × … = 450', () => {
    const d = Bill.read('ร้าน ไอทีซิตี้ จำกัด\nใบเสร็จรับเงิน เลขที่ RC-2026/0045\nวันที่ 3 ธ.ค. 2569\nรายการ จำนวน จำนวนเงิน\nเมาส์ Logitech M331 2 1,180.00\nคีย์บอร์ด Keychron K2 1 2,890.00\nสาย HDMI 2m 3 450.00\nรวม 4,520.00');
    assert.deepStrictEqual(d.items.map(i => [i.name, i.qty, i.amount]), [['เมาส์ Logitech M331', 2, 1180], ['คีย์บอร์ด Keychron K2', 1, 2890], ['สาย HDMI 2m', 3, 450]]);
    assert.deepStrictEqual([d.vendor, d.billNo, d.billDate, d.total], ['ร้าน ไอทีซิตี้ จำกัด', 'RC-2026/0045', '2026-12-03', 4520]);
  });

  console.log('Word template');
  await t('fill leaves no @@TOKEN@@ and drops VAT rows when there is no VAT', async () => {
    const tpl = fs.readFileSync(path.join(__dirname, '..', 'src', 'template', 'memo-template.docx'));
    const f = { item: 'Notebooks', project: 'OS', amount: 25000, currency: 'THB', vatMode: 'none' };
    const tt = M.totals(f);
    const out = await M.fill(JSZip, tpl, {}, {
      dateText: M.thaiDate('2026-12-03'), to: 'ก', from: 'ข', docNo: '', subject: 'ค', attach: 'ง', body: M.bodyText(f) + '\nบรรทัดสอง',
      purposes: ['APPROVE'], reqName: 'จ', reqTitle: 'ฉ', signName: 'ช', signTitle: 'ซ', apName: 'ฌ', apTitle: 'ญ', letterhead: 'ascg',
      amt: { ...tt, words: M.amountWords(f), showVat: false },
    }, null, {});
    const x = await (await JSZip.loadAsync(out)).file('word/document.xml').async('string');
    assert.ok(!/@@[A-Z_]+@@/.test(x), 'token left');
    assert.ok(!x.includes('ภาษีมูลค่าเพิ่ม 7%'), 'VAT row should be removed');
    assert.ok(x.includes('สองหมื่นห้าพันบาทถ้วน'), 'amount words');
    assert.ok(!x.includes('เอกสารแนบ: '), 'no attachment page without a picture');
  });


  console.log('bill.js — real bills');
  const fx = n => fs.readFileSync(path.join(__dirname, '..', 'test', 'fixtures', n), 'utf8');
  const readAll = (...files) => { const rs = files.map(f => Bill.read(fx(f))); return Bill.solid(rs[0]) ? rs[0] : Bill.mergeAll(rs); };
  const amounts = r => r.items.map(i => [i.qty, i.amount]);
  await t('Sale Order (PROSOFT): 4 rows, 2% discount, VAT', () => {
    const r = readAll('saleorder.ocr1.txt');
    assert.deepStrictEqual(amounts(r), [[100, 2649500], [250, 82500], [125, 2140000], [150, 2407500]]);
    assert.deepStrictEqual([r.subtotal, r.discount, r.net, r.vat, r.vatMode, r.total], [7279500, 145590, 7133910, 499373.7, 'add', 7633283.7]);
    assert.strictEqual(r.vendor, 'บริษัท ตัวอย่าง จำกัด'); assert.strictEqual(r.billDate, '2010-02-15');
  });
  await t('Com7 photo: 1 item, discount, no VAT line', () => {
    const r = readAll('com7.ocr1.txt', 'com7.ocr2.txt');
    assert.deepStrictEqual(amounts(r), [[1, 10500]]); assert.ok(/Tenda/.test(r.items[0].name));
    assert.deepStrictEqual([r.subtotal, r.discount, r.total, r.vatMode], [10500, 2550, 7950, 'none']);
    assert.strictEqual(r.billDate, '2026-12-02');
  });
  await t('ECOUNT tax invoice: VAT row lost by OCR, found from 62,500 × 1.07', () => {
    const r = readAll('ecount.ocr1.txt', 'ecount.ocr2.txt');
    assert.deepStrictEqual(r.items.map(i => [i.name, i.qty, i.amount]), [['เครื่องซักผ้า', 1, 17000], ['ทีวี 90 นิ้ว', 1, 39000], ['ลำโพง Al', 1, 6500]]);
    assert.deepStrictEqual([r.subtotal, r.vat, r.vatMode, r.total], [62500, 4375, 'add', 66875]);
    assert.strictEqual(r.vendor, 'บริษัท วันดี จำกัด'); assert.strictEqual(r.billNo, ''); assert.strictEqual(r.billDate, '2023-11-27');
  });
  await t('e-tax PDF text layer: 3 rows, VAT', () => {
    const r = Bill.read(fx('etax.pdf.txt'));
    assert.deepStrictEqual(amounts(r), [[2, 31980], [2, 980], [1, 1500]]);
    assert.deepStrictEqual([r.subtotal, r.vat, r.total], [34460, 2412.2, 36872.2]);
    assert.strictEqual(r.billNo, 'ETX2026-118204'); assert.strictEqual(r.billDate, '2026-11-28');
  });
  await t('online receipt without satang (ThaiBulkSMS)', () => {
    const r = Bill.read('สรุปแพ็กเกจและราคา\nแฟ็คเคจ @ เปลี่ยนแพ็คเคจ\nCorporate SMS - Starter Pack 1   v\nใช้โค้ดส่วนลด\nยอดรวม\nราคาแพ็คเคจ   1.500 บาท\nส่วนลด   0 บาท\nVat (7%)   105 บาท\nรวมทั้งหมด   1,605 un');
    assert.deepStrictEqual([r.items[0].amount, r.vat, r.total, r.vatMode], [1500, 105, 1605, 'add']);
  });
  await t('Thai tone mark put back before the final consonant (PDF text)', () => {
    assert.strictEqual(Bill.normalize('ค่าบริการติดตัง้ โปรแกรม กันน้ำ ครั้ง วันนี้'), 'ค่าบริการติดตั้ง โปรแกรม กันน้ำ ครั้ง วันนี้');
  });
  await t('OCR noise under the table is not glued onto the last item name', () => {
    const r = Bill.read('รายการ   จำนวน   จำนวนเงิน\nสาย HDMI 2 เมตร   2   580.00\nแฟลชไดรฟ์ 64GB   3   897.00\nแพลชเตรท0907 .7ฏ7ท\nรวมเงิน   1,477.00\nจำนวนเงินทั้งสิ้น   1,477.00');
    assert.deepStrictEqual(r.items.map(i => i.name), ['สาย HDMI 2 เมตร', 'แฟลชไดรฟ์ 64GB']);
  });
  await t('supermarket till slip (Big C): 13 lines, "2.000@ 175.00/PCS", Total 678', () => {
    const r = Bill.read(fx('bigc.ocr1.txt'));
    assert.strictEqual(r.items.length, 13);
    assert.deepStrictEqual([r.items[0].qty, r.items[0].unit, r.items[0].amount, r.items[1].qty, r.items[1].amount], [2, 175, 350, 2, 31]);
    assert.strictEqual(r.items.reduce((a, x) => a + x.amount, 0), 678);
    assert.deepStrictEqual([r.total, r.vendor, r.billDate], [678, 'MBC SAWAENGHA', '2015-08-16']);
    assert.ok(r.checks.includes('items') && r.checks.includes('total'));
  });

  console.log(process.exitCode ? '\nsome checks failed' : `\nall ${ok} checks passed`);
})();
