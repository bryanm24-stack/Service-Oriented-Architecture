const router = require('express').Router();
const wrap = require('../utils/asyncHandler');
const allow = require('../middlewares/methodNotAllowed');
const c = require('../controllers/planning');
router.route('/planning').get(wrap(c.index)).all(allow('GET'));
router.route('/manual-account').put(wrap(c.saveAccount)).all(allow('PUT'));
router.route('/savings-goals').post(wrap(c.createGoal)).all(allow('POST'));
router.route('/savings-goals/:id').get(wrap(c.showGoal)).put(wrap(c.updateGoal)).delete(wrap(c.deleteGoal)).all(allow('GET','PUT','DELETE'));
module.exports = router;
