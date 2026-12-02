// Entry kompatibilitas dengan server utama.
const app = require('./index');
if (require.main === module) app.startServer();
module.exports = app;
