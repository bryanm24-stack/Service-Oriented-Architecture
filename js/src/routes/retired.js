const router=require('express').Router();
for(const path of ['/recommendations/free','/recommendations/free/*','/budgets','/budgets/*','/planning','/manual-account','/savings-goals','/savings-goals/*']) {
  router.all(path,(req,res)=>res.status(410).set('Cache-Control','no-store, private').json({msg:'Fitur ini telah dihapus dari versi final. Gunakan transaksi, recurring, wishlist, dan laporan.'}));
}
module.exports=router;
