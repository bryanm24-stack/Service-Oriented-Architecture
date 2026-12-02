const { Op } = require('sequelize');
const { PDFDocument, StandardFonts, rgb } = require('../vendor/pdf-lib/pdf-lib.min');
const { Transaction, Category } = require('../models');
const { getExpenseReportSchema } = require('../utils/validation/reportSchemas');
const { parse } = require('../utils/validation/resourceSchemas');
const { toCents, fromCents } = require('../utils/money');

async function report(req) {
  const { startDate, endDate, sort } = parse(getExpenseReportSchema, req.query);
  const start = new Date(startDate + 'T00:00:00+07:00');
  const end = new Date(new Date(endDate + 'T00:00:00+07:00').getTime() + 86400000);
  const entries = await Transaction.findAll({
    where: { id_user: req.user.id, type: 'expense', createdAt: { [Op.gte]: start, [Op.lt]: end } },
    include: [{ model: Category, as: 'category', attributes: ['name'] }],
    order: [['createdAt', sort.toUpperCase()], ['id_transaction', sort.toUpperCase()]],
  });
  return {
    startDate, endDate, count: entries.length,
    total: fromCents(entries.reduce((sum, row) => sum + toCents(row.nominal), 0n)),
    entries: entries.map(row => ({
      id: row.id_transaction, occurrence: row.recurring_occurrence_id, amount: String(row.nominal),
      date: new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(row.createdAt),
      category: row.category?.name || '-', note: row.catatan || '',
    })),
  };
}

async function getExpensePdf(req, res) {
  const data = await report(req);
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(.12, .17, .22);
  const allowed = new Set(font.getCharacterSet());
  const printable = value => [...String(value).replace(/\s+/g, ' ')].map(c => allowed.has(c.codePointAt(0)) ? c : '?').join('');
  function fit(value, width, size) {
    const chars = [...printable(value)];
    let text = '';
    for (const ch of chars) {
      if (font.widthOfTextAtSize(text + ch, size) > width - 10) return text.trimEnd() + '...';
      text += ch;
    }
    return text;
  }
  let page, y;
  const draw = (value, x, top, size = 10, face = font) =>
    page.drawText(printable(value), { x, y: top, size, font: face, color: ink });
  function newPage() {
    page = pdf.addPage([595,842]);
    draw('Laporan pengeluaran', 42, 790, 21, bold);
    draw(data.startDate + ' s.d. ' + data.endDate + '  |  Asia/Jakarta', 42, 766);
    draw(data.count + ' transaksi     Total Rp ' + data.total, 42, 744, 12, bold);
    draw('Tanggal / transaksi',42,712,10,bold);
    draw('Kategori / referensi',185,712,10,bold);
    draw('Pengeluaran (Rp)',442,712,10,bold);
    draw('Halaman ' + pdf.getPageCount(),42,28,9);
    y = 690;
  }
  newPage();
  for (const row of data.entries) {
    if (y < 95) newPage();
    draw(row.date + '  #' + row.id,42,y);
    const amountWidth = font.widthOfTextAtSize(row.amount,10);
    draw(row.amount,550-amountWidth,y);
    draw(fit(row.category,239,10),185,y);
    const detail = row.occurrence ? 'Tagihan #' + row.occurrence + ' | ' + row.note : row.note;
    draw(fit(detail,506,9),42,y-14,9);
    y -= 39;
  }
  if (!data.count) draw('Belum ada pengeluaran tercatat pada periode ini.',42,y);
  res.set('Content-Type','application/pdf').set('Content-Disposition',
    'inline; filename="pengeluaran-' + data.startDate + '-' + data.endDate + '.pdf"').send(Buffer.from(await pdf.save()));
}
module.exports = { getExpensePdf, getExpenseJson: async (req,res) => res.json({ success: true, data: await report(req) }) };
