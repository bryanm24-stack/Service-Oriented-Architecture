const router = require('express').Router();
const users = require('../controllers/adminUsers');
const wrap = require('../utils/asyncHandler');
const methodNotAllowed = require('../middlewares/methodNotAllowed');

router.route('/').get(wrap(users.list)).all(methodNotAllowed('GET'));
router.route('/:id/ban').patch(wrap(users.ban)).all(methodNotAllowed('PATCH'));

module.exports = router;
