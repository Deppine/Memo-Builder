#!/usr/bin/env node
// Build src/template/memo-template.docx: the "Classic Refined" memo (A4) with @@TOKENS@@ that fill.js replaces.
// Usage: npm run build:template   (then npm run build to embed it in the pages)
const fs = require('fs');
const path = require('path');
const JSZip = require('jszip');
const HERE = __dirname;
const d = require('docx');
const { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, BorderStyle, ShadingType,
  AlignmentType, VerticalAlign, Header, Footer, ImageRun, HorizontalPositionRelativeFrom, VerticalPositionRelativeFrom,
  TextWrappingType, PositionalTab, PositionalTabAlignment, PositionalTabRelativeTo, PositionalTabLeader, PageNumber,
  SymbolRun, TableLayoutType, HeightRule } = d;

const FONT = 'Leelawadee UI';
const INK = '1C2340', DARK = '0B1338', MUTE = '6B7391', LINE = 'B9C1D6', SOFT = 'F3F5FA', BLUE = '0D29DC';
const W = 11906 - 2 * 1000;                     // A4 width minus 1000-twip margins = 9906
const pt = n => n * 2;                          // docx sizes are half-points
const run = (text, o = {}) => new TextRun({ text, font: FONT, size: pt(o.size || 11), bold: o.bold, color: o.color || INK });
const P = (children, o = {}) => new Paragraph({ children: [].concat(children), alignment: o.align, spacing: { before: o.before || 0, after: o.after || 0, ...(o.line ? { line: o.line } : {}) },
  indent: o.indent, border: o.border, keepNext: o.keepNext, keepLines: o.keepLines, pageBreakBefore: o.pageBreakBefore });
const b = (style = BorderStyle.SINGLE, size = 4, color = LINE) => ({ style, size, color });
const allB = { top: b(), bottom: b(), left: b(), right: b() };
const none = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
const cell = (children, o = {}) => new TableCell({ children: [].concat(children), width: { size: o.w, type: WidthType.DXA }, columnSpan: o.span,
  shading: o.fill ? { type: ShadingType.CLEAR, fill: o.fill, color: 'auto' } : undefined, verticalAlign: o.v || VerticalAlign.CENTER,
  borders: o.borders || allB, margins: { top: o.mt ?? 70, bottom: o.mb ?? 70, left: 140, right: 140 } });
const sym = (on) => new TextRun({ text: on ? '\u2611' : '\u2610', font: 'Segoe UI Symbol', size: pt(12), color: on ? BLUE : INK });

// ---------- header: letterhead picture across the top of the page ----------
const letterhead = fs.readFileSync(path.join(HERE, '..', 'assets', 'ascg-header.png'));
const header = new Header({ children: [new Paragraph({ children: [new ImageRun({ type: 'png', data: letterhead,
  transformation: { width: 783, height: 62 }, altText: { name: 'letterhead', description: 'letterhead', title: 'letterhead' },
  floating: { horizontalPosition: { relative: HorizontalPositionRelativeFrom.PAGE, offset: 50800 },
              verticalPosition: { relative: VerticalPositionRelativeFrom.PAGE, offset: 57150 },
              wrap: { type: TextWrappingType.NONE }, behindDocument: true, allowOverlap: true } })] })] });

// ---------- footer: company line + page x/y ----------
const footer = new Footer({ children: [new Paragraph({ border: { top: b(BorderStyle.SINGLE, 4, 'E3E7F1') }, spacing: { before: 60 },
  tabStops: [{ type: d.TabStopType.RIGHT, position: W }],
  children: [run('@@FOOT@@', { size: 8.5, color: '7A829C' }),
    new TextRun({ children: [new d.Tab(), 'หน้า ', PageNumber.CURRENT, '/', PageNumber.TOTAL_PAGES], font: FONT, size: pt(8.5), color: '7A829C' })] })] });

// ---------- document info table ----------
const L1 = 1650, V1 = 4556, L2 = 1250, V2 = 2450;   // = 9906
const label = (th, en) => [P(run(th, { bold: true, color: DARK })), P(run(en, { size: 8.5, color: MUTE }))];
const value = (tok) => P(run(tok));
const info = new Table({ width: { size: W, type: WidthType.DXA }, columnWidths: [L1, V1, L2, V2], layout: TableLayoutType.FIXED, rows: [
  new TableRow({ children: [cell(label('เรียน', 'To'), { w: L1, fill: SOFT }), cell(value('@@TO@@'), { w: V1 }), cell(label('วันที่', 'Date'), { w: L2, fill: SOFT }), cell(value('@@DATE@@'), { w: V2 })] }),
  new TableRow({ children: [cell(label('จาก', 'From'), { w: L1, fill: SOFT }), cell(value('@@FROM@@'), { w: V1 }), cell(label('เลขที่', 'No.'), { w: L2, fill: SOFT }), cell(value('@@DOCNO@@'), { w: V2 })] }),
  new TableRow({ children: [cell(label('เรื่อง', 'Subject'), { w: L1, fill: SOFT }), cell(value('@@SUBJECT@@'), { w: V1 + L2 + V2, span: 3 })] }),
  new TableRow({ children: [cell(label('เอกสารแนบ', 'Attachment'), { w: L1, fill: SOFT }), cell(value('@@ATTACH@@'), { w: V1 + L2 + V2, span: 3 })] }),
] });

// ---------- purpose row (4 checkboxes) ----------
const PW = [2476, 2476, 2477, 2477];
const pc = (tok, th, en, i) => cell([P([run(tok), run(' ' + th)]), P(run(en, { size: 8.5, color: MUTE }), { indent: { left: 300 } })],
  { w: PW[i], mt: 100, mb: 100, borders: { top: none, bottom: b(), left: i === 0 ? b() : none, right: i === 3 ? b() : none } });
const purpose = new Table({ width: { size: W, type: WidthType.DXA }, columnWidths: PW, layout: TableLayoutType.FIXED, rows: [new TableRow({ children: [
  pc('@@CB_INFO@@', 'เพื่อทราบ', 'For your information', 0), pc('@@CB_APPROVE@@', 'เพื่อการอนุมัติ', 'For your approval', 1),
  pc('@@CB_PROCESS@@', 'เพื่อดำเนินการ', 'On process', 2), pc('@@CB_REQUEST@@', 'ตามที่ท่านร้องขอ', 'As you requested', 3)] })] });

// ---------- amounts ----------
const A1 = 3300, A2 = 1500;
const amt = new Table({ width: { size: A1 + A2, type: WidthType.DXA }, columnWidths: [A1, A2], alignment: AlignmentType.RIGHT, layout: TableLayoutType.FIXED, rows: [
  new TableRow({ children: [cell(P(run('ราคาก่อนภาษีมูลค่าเพิ่ม')), { w: A1, mt: 50, mb: 50 }), cell(P(run('@@AMT_NET@@'), { align: AlignmentType.RIGHT }), { w: A2, mt: 50, mb: 50 })] }),
  new TableRow({ children: [cell(P(run('ภาษีมูลค่าเพิ่ม 7%')), { w: A1, mt: 50, mb: 50 }), cell(P(run('@@AMT_VAT@@'), { align: AlignmentType.RIGHT }), { w: A2, mt: 50, mb: 50 })] }),
  new TableRow({ children: [
    cell(P(run('รวมทั้งสิ้น (บาท)', { bold: true, color: 'FFFFFF' })), { w: A1, fill: BLUE, mt: 60, mb: 60, borders: { top: b(BorderStyle.SINGLE, 4, BLUE), bottom: b(BorderStyle.SINGLE, 4, BLUE), left: b(BorderStyle.SINGLE, 4, BLUE), right: b(BorderStyle.SINGLE, 4, BLUE) } }),
    cell(P(run('@@AMT_TOTAL@@', { bold: true, color: 'FFFFFF' }), { align: AlignmentType.RIGHT }), { w: A2, fill: BLUE, mt: 60, mb: 60, borders: { top: b(BorderStyle.SINGLE, 4, BLUE), bottom: b(BorderStyle.SINGLE, 4, BLUE), left: b(BorderStyle.SINGLE, 4, BLUE), right: b(BorderStyle.SINGLE, 4, BLUE) } })] }),
] });

// ---------- signatures ----------
const S = [3302, 3302, 3302];
const decision = (a, c) => a ? P([sym(false), run(' ' + a + '      ', { size: 10 }), sym(false), run(' ' + c, { size: 10 })], { align: AlignmentType.CENTER, before: 100 })
                            : P(run(' ', { size: 10 }), { before: 100 });
const sigCell = (dec, name, title, i) => cell([
  dec, P(run(' '), { before: 380 }),
  P(run(' ', { size: 6 }), { border: { bottom: b(BorderStyle.DOTTED, 6, '5B6483') }, indent: { left: 200, right: 200 } }),
  P(run('( ' + name + ' )'), { align: AlignmentType.CENTER, before: 100 }),
  P(run(title, { size: 10, color: '5B6483' }), { align: AlignmentType.CENTER }),
  P(run('วันที่ ____/____/______', { size: 9.5, color: MUTE }), { align: AlignmentType.CENTER, before: 100, after: 120 }),
], { w: S[i], v: VerticalAlign.TOP, mt: 0, mb: 0 });
const head = (t, i) => cell(P(run(t, { bold: true, color: DARK }), { align: AlignmentType.CENTER }), { w: S[i], fill: SOFT, mt: 60, mb: 60 });
const sigs = new Table({ width: { size: W, type: WidthType.DXA }, columnWidths: S, layout: TableLayoutType.FIXED, rows: [
  new TableRow({ cantSplit: true, children: [head('ผู้ขอเบิก', 0), head('ผู้ตรวจสอบ', 1), head('ผู้อนุมัติ', 2)] }),
  new TableRow({ cantSplit: true, children: [
    sigCell(decision(), '@@REQ_NAME@@', '@@REQ_TITLE@@', 0),
    sigCell(decision('เห็นควร', 'ไม่เห็นควร'), '@@SIGN_NAME@@', '@@SIGN_TITLE@@', 1),
    sigCell(decision('อนุมัติ', 'ไม่อนุมัติ'), '@@AP_NAME@@', '@@AP_TITLE@@', 2)] }),
] });

const body = [
  P(run('INTERNAL MEMORANDUM', { size: 16, bold: true, color: DARK }), { align: AlignmentType.CENTER }),
  P(run('บันทึกข้อความภายใน', { size: 10.5, color: '5B6483' }), { align: AlignmentType.CENTER, after: 200 }),
  info, purpose,
  P(run('รายละเอียด', { bold: true, color: BLUE }), { before: 260, after: 100, border: { bottom: b(BorderStyle.SINGLE, 12, BLUE) }, keepNext: true }),
  P(run('@@BODY@@'), { align: AlignmentType.LEFT, indent: { firstLine: 567 }, after: 60 }),
  P(run(' ', { size: 6 }), { keepNext: true }),
  amt,
  P(run('(@@AMT_WORDS@@)', { size: 9.5, color: '5B6483' }), { align: AlignmentType.RIGHT, before: 60 }),
  P(run('จึงเรียนมาเพื่อโปรดพิจารณาอนุมัติ'), { indent: { firstLine: 567 }, before: 280, after: 300, keepNext: true }),
  sigs,
  P(run('เอกสารแนบ: @@EV_CAPTION@@', { size: 10, color: '5B6483' }), { pageBreakBefore: true, after: 160 }),
  P(run('@@EVIDENCE@@'), { align: AlignmentType.CENTER }),
];

const doc = new Document({
  styles: { default: { document: { run: { font: FONT, size: pt(11), color: INK } } } },
  sections: [{ properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1500, bottom: 1100, left: 1000, right: 1000, header: 120, footer: 500 } } },
    headers: { default: header }, footers: { default: footer }, children: body }],
});
// Finalize: give the letterhead a stable name (fill.js swaps it for Advanced iService) and drop folder entries,
// which Word has refused when files are opened through cloud co-editing.
async function finalize(buf) {
  const zin = await JSZip.loadAsync(buf);
  const media = Object.keys(zin.files).filter(n => n.startsWith('word/media/') && !zin.files[n].dir);
  if (media.length !== 1) throw new Error('expected one image in the template, found ' + media.length);
  const oldName = media[0].slice('word/'.length);
  const out = new JSZip();
  for (const [name, f] of Object.entries(zin.files)) {
    if (f.dir) continue;
    let data = await f.async('nodebuffer');
    let target = name === media[0] ? 'word/media/letterhead.png' : name;
    if (name.endsWith('.rels')) data = Buffer.from(data.toString('utf8').split(oldName).join('media/letterhead.png'));
    out.file(target, data, { createFolders: false });
  }
  for (const n of Object.keys(out.files)) if (out.files[n].dir) delete out.files[n];
  return out.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

Packer.toBuffer(doc).then(finalize).then(buf => {
  const dest = path.join(HERE, 'memo-template.docx');
  fs.writeFileSync(dest, buf);
  console.log(`built ${path.relative(process.cwd(), dest)} (${(buf.length / 1024).toFixed(0)} KB)`);
}).catch(e => { console.error('✗ ' + e.message); process.exit(1); });
