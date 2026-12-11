module.exports = (err, req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }

  const code = err.original?.code || err.parent?.code || err.code;

  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({
      msg: 'Body bukan JSON yang valid',
    });
  }

  if (err.type === 'entity.too.large') {
    return res.status(413).json({
      msg: 'Body melebihi batas ukuran',
    });
  }

  if (err.name === 'SequelizeUniqueConstraintError' || code === 'ER_DUP_ENTRY') {
    return res.status(409).json({
      msg: 'Data dengan nilai unik tersebut sudah ada',
    });
  }

  if (err.name === 'SequelizeForeignKeyConstraintError') {
    return res.status(409).json({
      msg: 'Data masih digunakan atau referensi tidak tersedia',
    });
  }

  if (err.name === 'SequelizeValidationError') {
    return res.status(400).json({
      msg: 'Validasi gagal',
      errors: err.errors.map((item) => ({
        field: item.path || '_model',
        message: `${item.path || '_model'} tidak valid`,
      })),
    });
  }

  if (err.status === 400 && Array.isArray(err.details)) {
    return res.status(400).json({
      msg: 'Validasi gagal',
      errors: err.details,
    });
  }

  if (err.expose === true && [400, 401, 403, 404, 409, 429, 502, 503, 504].includes(err.status)) {
    if (err.status === 429 && err.retryAfter) res.set('Retry-After', String(err.retryAfter));
    return res.status(err.status).json({
      msg: err.message,
      ...(typeof err.code === 'string' ? { code: err.code } : {}),
    });
  }

  if (
    ['ECONNREFUSED', 'PROTOCOL_CONNECTION_LOST', 'ER_ACCESS_DENIED_ERROR'].includes(code) ||
    err.name?.startsWith('SequelizeConnection')
  ) {
    return res.status(503).json({
      msg: 'Database belum dapat dihubungi',
    });
  }

  // SOA_AI_SAFE_DIAGNOSTIC_V1
  const diagnosticCode = err.original?.code || err.parent?.code || err.code;
  const diagnosticName = /^(?:Error|TypeError|RangeError|ReferenceError|SyntaxError|Sequelize[A-Za-z]*Error)$/.test(err.name || '') ? err.name : 'Error';
  const diagnosticRaw = String(err.original?.sqlMessage || err.parent?.sqlMessage || err.message || '');
  const diagnosticHint = diagnosticRaw.match(/^(?:Unknown column '[A-Za-z0-9_.$]+' in '[A-Za-z0-9_ ]+'|Table '[A-Za-z0-9_.$]+' doesn't exist|[A-Za-z_$][A-Za-z0-9_.$]* is not a function|Cannot read properties of (?:undefined|null) \(reading '[A-Za-z0-9_$]+'\)|Invalid time value|Format nominal tersimpan tidak valid)$/);
  const diagnosticFrames = String(err.stack || '').split('\n').slice(1).filter(frame => /^\s*at /.test(frame) && /\.js:\d+:\d+\)?$/.test(frame)).slice(0, 5).map(frame => frame.trim());
  console.error('[ERROR_DETAIL]', JSON.stringify({
    name: diagnosticName,
    code: /^(?:ER_[A-Z_]+|E[A-Z_]+)$/.test(String(diagnosticCode || '')) ? diagnosticCode : undefined,
    hint: diagnosticHint ? diagnosticHint[0] : undefined,
    at: diagnosticFrames,
  }));

  return res.status(500).json({
    msg: 'Terjadi kesalahan pada server',
  });
};
