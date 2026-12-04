/*
 * Reads an attached bill in the browser: image (OCR, Tesseract.js) or PDF (text layer, pdf.js).
 * Returns { bill: Bill.read(...) result, image: PNG/JPEG Blob for the memo's attachment page, w, h, text, how }.
 * Both libraries come from jsDelivr the first time (about 8 MB for Thai OCR) and are cached by the browser.
 */
const BillReader = (() => {
  const TESS = 'https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/tesseract.min.js';
  const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/';
  let worker = null, pdfjs = null;

  function script(src) {
    return new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('load')); document.head.append(s); });
  }
  async function ocrWorker(say) {
    if (worker) return worker;
    say('กำลังเตรียมตัวอ่านภาษาไทย (ครั้งแรกโหลดประมาณ 8 MB)…');
    if (!window.Tesseract) await script(TESS);
    worker = await Tesseract.createWorker(['tha', 'eng']);
    await worker.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1' });
    return worker;
  }
  async function pdfLib() {
    if (pdfjs) return pdfjs;
    pdfjs = await import(PDFJS + 'pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.mjs';
    return pdfjs;
  }

  /** grey, upscaled copy; with bin=true also an adaptive threshold, which clears shaded table cells */
  function prep(src, bin) {
    const sc = Math.min(3, Math.max(1, 1400 / src.width));
    const c = document.createElement('canvas'); c.width = Math.round(src.width * sc); c.height = Math.round(src.height * sc);
    const g = c.getContext('2d', { willReadFrequently: true }); g.filter = 'grayscale(1) contrast(1.2)'; g.drawImage(src, 0, 0, c.width, c.height);
    if (!bin) return c;
    const W = c.width, H = c.height, d = g.getImageData(0, 0, W, H), p = d.data;
    const S = new Float64Array((W + 1) * (H + 1));
    for (let y = 0; y < H; y++) { let row = 0; for (let x = 0; x < W; x++) { row += p[(y * W + x) * 4]; S[(y + 1) * (W + 1) + x + 1] = S[y * (W + 1) + x + 1] + row; } }
    const r = 25, k = 0.12;
    for (let y = 0; y < H; y++) {
      const y0 = Math.max(0, y - r), y1 = Math.min(H, y + r + 1);
      for (let x = 0; x < W; x++) {
        const x0 = Math.max(0, x - r), x1 = Math.min(W, x + r + 1);
        const m = (S[y1 * (W + 1) + x1] - S[y0 * (W + 1) + x1] - S[y1 * (W + 1) + x0] + S[y0 * (W + 1) + x0]) / ((x1 - x0) * (y1 - y0));
        const i = (y * W + x) * 4, v = p[i] < m * (1 - k) ? 0 : 255; p[i] = p[i + 1] = p[i + 2] = v;
      }
    }
    g.putImageData(d, 0, 0); return c;
  }

  /** OCR an image: plain pass first; a second, thresholded pass only when the first does not add up */
  async function ocrImage(src, say) {
    const w = await ocrWorker(say);
    say('กำลังอ่านบิล…');
    const t1 = (await w.recognize(prep(src, false))).data.text || '';
    const r1 = Bill.read(t1);
    if (Bill.solid(r1)) return { bill: r1, text: t1, how: 'ocr' };
    say('กำลังอ่านบิลอีกรอบให้ละเอียดขึ้น…');
    const t2 = (await w.recognize(prep(src, true))).data.text || '';
    return { bill: Bill.mergeAll([r1, Bill.read(t2)]), text: t1 + '\n\n----- รอบที่ 2 -----\n' + t2, how: 'ocr2' };
  }

  const toBlob = (c, type, q) => new Promise(ok => c.toBlob(ok, type, q));

  async function readImage(file, say) {
    const bmp = await createImageBitmap(file);
    const r = await ocrImage(bmp, say);
    return { ...r, image: file, w: bmp.width, h: bmp.height };
  }

  async function readPdf(file, say) {
    say('กำลังเปิด PDF…');
    const lib = await pdfLib();
    const doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), cMapUrl: PDFJS.replace('build/', 'cmaps/'), cMapPacked: true,
      standardFontDataUrl: PDFJS.replace('build/', 'standard_fonts/') }).promise;
    const page = await doc.getPage(1);
    // picture of page 1 for the memo's attachment page
    const vp = page.getViewport({ scale: 2 });
    const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: g, viewport: vp }).promise;
    const image = await toBlob(c, 'image/png');
    // the text layer of every page; a scanned PDF has none, so read its picture instead
    let text = '';
    for (let n = 1; n <= Math.min(doc.numPages, 5); n++) text += Bill.pdfLines((await (await doc.getPage(n)).getTextContent()).items) + '\n';
    if ((text.match(/[A-Za-zก-๙0-9]/g) || []).length > 40) return { bill: Bill.read(text), text, how: 'pdf', image, w: c.width, h: c.height };
    const r = await ocrImage(c, say);
    return { ...r, how: 'pdf-ocr', image, w: c.width, h: c.height };
  }

  /** file: an image or a PDF; say(msg) gets progress messages */
  async function read(file, say = () => {}) {
    const pdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name || '');
    return pdf ? readPdf(file, say) : readImage(file, say);
  }
  return { read };
})();
