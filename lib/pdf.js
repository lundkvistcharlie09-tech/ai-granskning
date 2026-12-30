// Ritar ett dokument (rubriker, stycken, tabeller …) som en riktig PDF med markerbar text.

const GOLD = '#a8895c', INK = '#21190f', SUB = '#6e6455', LINE = '#e3d9c6', TINT = '#f6efe2';
const TYPES = new Set(['h', 'p', 'ul', 'kv', 'table', 'callout', 'timeline']);

// Standardtypsnittet i PDF kan inte visa allt: ta bort det som inte finns, byt ut det som går
const clean = s => String(s == null ? '' : s)
  .replace(/[\u00a0\u202f\u2009]/g, ' ').replace(/\u2212/g, '-').replace(/→/g, '->').replace(/≈/g, 'ca ').replace(/[✓✔]/g, '+').replace(/[✗✕]/g, 'x')
  .replace(/[^\u0020-\u007e\u00a1-\u00ff\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u2026\u20ac\n]/g, '');

function validate(doc) {
  const str = (v, n) => typeof v === 'string' && v.length <= n;
  if (!doc || !str(doc.title, 200) || !Array.isArray(doc.blocks) || doc.blocks.length > 300) return false;
  if (doc.subtitle != null && !str(doc.subtitle, 300)) return false;
  if (doc.company != null && !str(doc.company, 200)) return false;
  if (doc.meta != null && !str(doc.meta, 300)) return false;
  const arr = (a, max) => Array.isArray(a) && a.length <= max && a.every(x => typeof x === 'string' && x.length <= 2000);
  return doc.blocks.every(b => {
    if (!b || !TYPES.has(b.t)) return false;
    if (b.t === 'h' || b.t === 'p' || b.t === 'callout') return str(b.text, 4000);
    if (b.t === 'ul') return arr(b.items, 60);
    if (b.t === 'kv') return Array.isArray(b.rows) && b.rows.length <= 60 && b.rows.every(r => arr(r, 3));
    if (b.t === 'table') return arr(b.head, 8) && Array.isArray(b.rows) && b.rows.length <= 80 && b.rows.every(r => arr(r, 8));
    if (b.t === 'timeline') return Array.isArray(b.items) && b.items.length <= 30 && b.items.every(i => i && str(i.day, 40) && str(i.title, 200) && str(i.text || '', 2000));
    return false;
  });
}

function render(doc, out) {
  const PDFDocument = require('pdfkit'); // laddas först när en PDF skapas, så resten av sajten aldrig påverkas
  const pdf = new PDFDocument({ size: 'A4', margins: { top: 64, bottom: 64, left: 56, right: 56 }, bufferPages: true,
    info: { Title: clean(doc.title), Author: 'Nestra', Subject: 'AI-granskning' } });
  pdf.pipe(out);
  const L = 56, W = pdf.page.width - 112, bottom = () => pdf.page.height - 64;
  const need = h => { if (pdf.y + h > bottom()) pdf.addPage(); };

  // sidhuvud
  pdf.rect(0, 0, pdf.page.width, 6).fill(GOLD);
  pdf.y = 64;
  if (doc.company) pdf.font('Helvetica').fontSize(10).fillColor(GOLD).text(clean(doc.company), L, pdf.y, { width: W });
  pdf.moveDown(.4).font('Helvetica-Bold').fontSize(26).fillColor(INK).text(clean(doc.title), L, pdf.y, { width: W });
  if (doc.subtitle) pdf.moveDown(.3).font('Helvetica').fontSize(12).fillColor(SUB).text(clean(doc.subtitle), L, pdf.y, { width: W });
  if (doc.meta) pdf.moveDown(.3).font('Helvetica').fontSize(9.5).fillColor(SUB).text(clean(doc.meta), L, pdf.y, { width: W });
  pdf.moveDown(.8); pdf.moveTo(L, pdf.y).lineTo(L + W, pdf.y).lineWidth(.8).strokeColor(GOLD).stroke(); pdf.moveDown(1);

  for (const b of doc.blocks) {
    if (b.t === 'h') {
      need(60); pdf.moveDown(.9).font('Helvetica-Bold').fontSize(15).fillColor(INK).text(clean(b.text), L, pdf.y, { width: W });
      pdf.moveDown(.25); pdf.rect(L, pdf.y, 26, 1.6).fill(GOLD); pdf.moveDown(.6);
    } else if (b.t === 'p') {
      pdf.font('Helvetica').fontSize(10.5).fillColor(INK).text(clean(b.text), L, pdf.y, { width: W, lineGap: 3 }); pdf.moveDown(.6);
    } else if (b.t === 'ul') {
      need(30); pdf.font('Helvetica').fontSize(10.5).fillColor(INK).list(b.items.map(clean), L, pdf.y, { width: W, bulletRadius: 1.6, textIndent: 14, bulletIndent: 4, lineGap: 3 }); pdf.moveDown(.6);
    } else if (b.t === 'kv') {
      for (const [k, v, note] of b.rows) {
        pdf.font('Helvetica').fontSize(10.5);
        const hl = pdf.heightOfString(clean(k), { width: 300 }), hn = note ? (pdf.fontSize(9).heightOfString(clean(note), { width: 300 }) + 2) : 0;
        const hv = pdf.font('Helvetica-Bold').fontSize(10.5).heightOfString(clean(v || ''), { width: W - 310 });
        const h = Math.max(hl + hn, hv, 14) + 10; need(h);
        const y = pdf.y;
        pdf.font('Helvetica').fontSize(10.5).fillColor(INK).text(clean(k), L, y + 4, { width: 300 });
        if (note) pdf.font('Helvetica').fontSize(9).fillColor(SUB).text(clean(note), L, y + 4 + hl + 1, { width: 300 });
        pdf.font('Helvetica-Bold').fontSize(10.5).fillColor(INK).text(clean(v || ''), L + 310, y + 4, { width: W - 310, align: 'right' });
        pdf.moveTo(L, y + h).lineTo(L + W, y + h).lineWidth(.5).strokeColor(LINE).stroke(); pdf.y = y + h;
      }
      pdf.moveDown(.6);
    } else if (b.t === 'table') {
      const n = b.head.length, first = n > 1 ? W * (n > 3 ? .34 : .45) : W, rest = n > 1 ? (W - first) / (n - 1) : 0;
      const xs = b.head.map((_, i) => L + (i === 0 ? 0 : first + (i - 1) * rest)), ws = b.head.map((_, i) => (i === 0 ? first : rest) - 8);
      const row = (cells, bold, bg) => {
        pdf.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(9.5);
        const h = Math.max(...cells.map((c, i) => pdf.heightOfString(clean(c), { width: ws[i] }))) + 10; need(h);
        const y = pdf.y; if (bg) pdf.rect(L, y, W, h).fill(bg);
        cells.forEach((c, i) => pdf.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(9.5).fillColor(INK).text(clean(c), xs[i] + 4, y + 5, { width: ws[i], align: i === 0 ? 'left' : (/^[~\d\s.,%kr–-]+$/.test(String(c)) ? 'right' : 'left') }));
        pdf.moveTo(L, y + h).lineTo(L + W, y + h).lineWidth(.5).strokeColor(LINE).stroke(); pdf.y = y + h;
      };
      row(b.head, true, TINT); b.rows.forEach(r => row(r.concat(Array(n).fill('')).slice(0, n), false)); pdf.moveDown(.8);
    } else if (b.t === 'callout') {
      pdf.font('Helvetica').fontSize(10.5);
      const h = pdf.heightOfString(clean(b.text), { width: W - 28, lineGap: 3 }) + 22; need(h);
      const y = pdf.y; pdf.rect(L, y, W, h).fill(TINT); pdf.rect(L, y, 3, h).fill(GOLD);
      pdf.font('Helvetica').fontSize(10.5).fillColor(INK).text(clean(b.text), L + 16, y + 11, { width: W - 28, lineGap: 3 }); pdf.y = y + h; pdf.moveDown(.8);
    } else if (b.t === 'timeline') {
      for (const it of b.items) {
        pdf.font('Helvetica-Bold').fontSize(10.5);
        const h = Math.max(14, pdf.heightOfString(clean(it.title), { width: W - 84 }) + (it.text ? pdf.font('Helvetica').fontSize(10).heightOfString(clean(it.text), { width: W - 84, lineGap: 2 }) + 3 : 0)) + 12; need(h);
        const y = pdf.y;
        pdf.font('Helvetica-Bold').fontSize(10).fillColor(GOLD).text(clean(it.day), L, y + 2, { width: 70 });
        pdf.font('Helvetica-Bold').fontSize(10.5).fillColor(INK).text(clean(it.title), L + 80, y + 2, { width: W - 84 });
        if (it.text) pdf.font('Helvetica').fontSize(10).fillColor(SUB).text(clean(it.text), L + 80, pdf.y + 2, { width: W - 84, lineGap: 2 });
        pdf.y = y + h;
        pdf.moveTo(L, pdf.y).lineTo(L + W, pdf.y).lineWidth(.5).strokeColor(LINE).stroke();
      }
      pdf.moveDown(.6);
    }
  }

  // sidfot med sidnummer
  const range = pdf.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    pdf.switchToPage(i); const m = pdf.page.margins.bottom; pdf.page.margins.bottom = 0;
    pdf.font('Helvetica').fontSize(8.5).fillColor(SUB).text(`${clean(doc.company || 'Nestra')}  |  AI-granskning`, L, pdf.page.height - 40, { width: W / 2, lineBreak: false });
    pdf.text(`Sida ${i + 1} av ${range.count}`, L + W / 2, pdf.page.height - 40, { width: W / 2, align: 'right', lineBreak: false });
    pdf.page.margins.bottom = m;
  }
  pdf.end();
}

module.exports = { render, validate, clean };
