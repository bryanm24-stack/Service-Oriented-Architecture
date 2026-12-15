const { PDFDocument, StandardFonts, rgb } = require('../vendor/pdf-lib/pdf-lib.min');

const ink = rgb(0.08, 0.18, 0.16);
const teal = rgb(0.04, 0.4, 0.37);
const muted = rgb(0.25, 0.34, 0.34);
const border = rgb(0.8, 0.87, 0.84);
const right = 553;
const bottom = 68;

// Avoid converting large DECIMAL totals to floating point.
function rupiah(value) {
  const [whole, fraction = '00'] = String(value).split('.');
  return 'Rp' + whole.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + fraction.padEnd(2, '0');
}

function linesOf(text, font, size, width) {
  const lines = [];
  for (const paragraph of text.split(/\r\n?|\n/)) {
    let line = '';
    for (const word of paragraph.trim().split(/\s+/)) {
      const next = line ? line + ' ' + word : word;
      if (font.widthOfTextAtSize(next, size) <= width) {
        line = next;
        continue;
      }
      if (line) lines.push(line);
      line = '';
      for (const char of word) {
        if (font.widthOfTextAtSize(line + char, size) > width) {
          lines.push(line);
          line = '';
        }
        line += char;
      }
    }
    lines.push(line);
  }
  return lines;
}

async function renderExpenses(data) {
  const pdf = await PDFDocument.create();
  pdf.setTitle('Laporan pengeluaran ' + data.startDate + ' - ' + data.endDate);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const allowed = new Set(font.getCharacterSet());
  const printable = value => Array.from(String(value).normalize('NFC'), char =>
    allowed.has(char.codePointAt(0)) || /\s/.test(char) ? char : '?').join('');
  let page, y;
  const draw = (text, x, top, size = 10, face = font, color = ink) =>
    page.drawText(text, { x, y: top, size, font: face, color });
  const aligned = (text, top, size = 10, face = bold, color = ink) =>
    draw(text, right - face.widthOfTextAtSize(text, size), top, size, face, color);
  const rule = top => page.drawLine({
    start: { x: 42, y: top }, end: { x: right, y: top }, color: border, thickness: 0.65,
  });
  function newPage() {
    page = pdf.addPage([595, 842]);
    draw('ProjectSOA', 42, 792, 11, bold, teal);
    aligned(data.startDate + '  –  ' + data.endDate + '   /   WIB', 792, 10, font, muted);
    draw('Laporan pengeluaran', 42, 753, 21, bold);
    draw(data.count + ' transaksi', 42, 733, 10, font, muted);
    aligned('Total periode', 762, 9, font, muted);
    aligned(rupiah(data.total), 739, 14, bold, teal);
    page.drawRectangle({ x: 36, y: 687, width: 523, height: 28, color: rgb(0.92, 0.96, 0.94) });
    draw('Tanggal / ID', 42, 697, 10, bold);
    draw('Kategori dan catatan', 157, 697, 10, bold);
    aligned('Pengeluaran', 697);
    y = 666;
  }

  newPage();
  for (const row of data.entries) {
    const detail = row.occurrence ? 'Tagihan #' + row.occurrence + ' | ' + row.note : row.note;
    const category = linesOf(printable(row.category), bold, 10, 245);
    const notes = detail ? linesOf(printable(detail), font, 9.5, 245) : [];
    const height = Math.max(2, category.length + notes.length) * 13 + 20;
    // Keep regular rows intact. Repeat the reference, never the amount, on continuation pages.
    if (y - Math.min(height, 666 - bottom) < bottom) newPage();
    draw(row.date, 42, y);
    draw('#' + row.id, 42, y - 13, 9, font, muted);
    aligned(rupiah(row.amount), y);
    const startY = y;
    const startPage = page;
    for (const [lines, face, size, color] of [[category, bold, 10, ink], [notes, font, 9.5, muted]]) {
      for (const line of lines) {
        if (y < bottom) {
          newPage();
          draw('#' + row.id + ' (lanjutan)', 42, y, 9, bold, teal);
        }
        if (line) draw(line, 157, y, size, face, color);
        y -= 13;
      }
    }
    if (page === startPage) y = Math.min(y, startY - 26);
    rule(y + 1);
    y -= 20;
  }
  if (!data.count) draw('Belum ada pengeluaran tercatat pada periode ini.', 42, y, 11, font, muted);
  const pages = pdf.getPages();
  pages.forEach((sheet, index) => {
    page = sheet;
    rule(47);
    draw('Pengeluaran pribadi  /  IDR', 42, 29, 9, font, muted);
    aligned('Halaman ' + (index + 1) + ' dari ' + pages.length, 29, 9, font, muted);
  });
  return Buffer.from(await pdf.save());
}

module.exports = { renderExpenses };
