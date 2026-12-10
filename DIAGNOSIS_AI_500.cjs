'use strict';

const fs = require('node:fs');
const path = require('node:path');

const marker = '// SOA_AI_SAFE_DIAGNOSTIC_V1';
const candidates = [
  path.join(process.cwd(), 'js', 'src', 'middlewares', 'errorHandler.js'),
  path.join(process.cwd(), 'src', 'middlewares', 'errorHandler.js'),
];
const file = candidates.find(candidate => fs.existsSync(candidate));
if (!file) {
  console.error('Buka terminal di folder utama proyek (yang berisi js dan laravel), lalu jalankan script ini kembali.');
  process.exitCode = 1;
} else {
  const source = fs.readFileSync(file, 'utf8');
  if (source.includes(marker)) {
    console.log('Diagnosis sudah aktif. Restart server JS, lalu coba satu pertanyaan dari browser.');
  } else {
    const line = /console\.error\(\s*(['"])\[ERROR\] Kesalahan internal server\1\s*\);/;
    if (!line.test(source)) {
      console.error('Baris log proyek ini berbeda. File tidak diubah. Kirim file js/src/middlewares/errorHandler.js untuk diperiksa.');
      process.exitCode = 1;
    } else {
      const diagnostic = [
        marker,
        "  const diagnosticCode = err.original?.code || err.parent?.code || err.code;",
        "  const diagnosticName = /^(?:Error|TypeError|RangeError|ReferenceError|SyntaxError|Sequelize[A-Za-z]*Error)$/.test(err.name || '') ? err.name : 'Error';",
        "  const diagnosticRaw = String(err.original?.sqlMessage || err.parent?.sqlMessage || err.message || '');",
        "  const diagnosticHint = diagnosticRaw.match(/^(?:Unknown column '[A-Za-z0-9_.$]+' in '[A-Za-z0-9_ ]+'|Table '[A-Za-z0-9_.$]+' doesn't exist|[A-Za-z_$][A-Za-z0-9_.$]* is not a function|Cannot read properties of (?:undefined|null) \\(reading '[A-Za-z0-9_$]+'\\)|Invalid time value|Format nominal tersimpan tidak valid)$/);",
        "  const diagnosticFrames = String(err.stack || '').split('\\n').slice(1).filter(frame => /^\\s*at /.test(frame) && /\\.js:\\d+:\\d+\\)?$/.test(frame)).slice(0, 5).map(frame => frame.trim());",
        "  console.error('[ERROR_DETAIL]', JSON.stringify({",
        "    name: diagnosticName,",
        "    code: /^(?:ER_[A-Z_]+|E[A-Z_]+)$/.test(String(diagnosticCode || '')) ? diagnosticCode : undefined,",
        "    hint: diagnosticHint ? diagnosticHint[0] : undefined,",
        "    at: diagnosticFrames,",
        "  }));",
      ].join('\n');
      const backup = file + '.before-ai-diagnostic.bak';
      if (!fs.existsSync(backup)) fs.writeFileSync(backup, source, { flag: 'wx' });
      const patched = source.replace(line, () => diagnostic);
      // Check syntax before changing the middleware on disk.
      new Function('module', 'exports', 'require', patched);
      fs.writeFileSync(file, patched);
      console.log('Diagnosis aktif. Cadangan dibuat pada errorHandler.js.before-ai-diagnostic.bak.');
      console.log('Restart server JS, klik Analisis keuangan satu kali, lalu kirim baris [ERROR_DETAIL] dari terminal.');
      console.log('Log diagnosis hanya memuat jenis error, kode DB, petunjuk yang dibatasi, dan lokasi kode.');
    }
  }
}
