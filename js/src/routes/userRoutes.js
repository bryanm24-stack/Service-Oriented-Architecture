const router = require('express').Router();
const controller = require('../controllers/UserController');
const transactions = require('../controllers/transactionControllers');
const asyncHandler = require('../utils/asyncHandler');
const methodNotAllowed = require('../middlewares/methodNotAllowed');

router
  .route('/')
  .get(require('../middlewares/auth').checkRoles(['admin']), asyncHandler(controller.getAllUsers))
  .post(require('../middlewares/auth').checkRoles(['admin']), asyncHandler(controller.createUser))
  .all(methodNotAllowed('GET', 'POST'));

router
  .route('/:id/transactions')
  .get(asyncHandler(transactions.getTransactionsByUser))
  .all(methodNotAllowed('GET'));

router.all('/:id/budgets', (req,res)=>res.status(410).json({msg:'Fitur anggaran telah dihentikan.'}));

router
  .route('/:id/subscription-status')
  .get(asyncHandler(controller.getUserSubscription))
  .all(methodNotAllowed('GET'));

router
  .route('/:id')
  .get(asyncHandler(controller.getUserById))
  .put(asyncHandler(controller.updateUser))
  .patch(asyncHandler(controller.patchUser))
  .delete(asyncHandler(controller.deleteUser))
  .all(methodNotAllowed('GET', 'PUT', 'PATCH', 'DELETE'));

module.exports = router;
