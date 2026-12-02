const router = require('express').Router();
const report = require('../controllers/reportController');
const wrap = require('../utils/asyncHandler');
router.get('/expenses', wrap(report.getExpenseJson));
router.get('/expenses/pdf', wrap(report.getExpensePdf));
module.exports = router;
