'use strict';
const path=require('node:path');
require('dotenv').config({path:path.join(__dirname,'../.env')});
const db=require('../src/models');
const {CUSTOMER_PROFILES}=require('../src/services/demoCustomer');
const {seedCustomerDemo,PASSWORD}=require('./seed-customer-demo');
const {todayJakarta}=require('../src/services/recurringCalendar');
async function seedCustomerDummy({asOf=todayJakarta(),allowTest=false}={}) {
  // One transaction covers the ten owners. An email collision rolls the batch back.
  for(let attempt=0;attempt<3;attempt++){
    try{
      const accounts=await db.sequelize.transaction(async transaction=>{
        const results=[];
        for(const profile of CUSTOMER_PROFILES)results.push(await seedCustomerDemo({profile,transaction,asOf,allowTest}));
        return results;
      });
      return {accounts,created:accounts.filter(a=>a.created).length,preserved:accounts.filter(a=>!a.created).length,initial_password:PASSWORD,provider_calls:0,note:'Password awal berlaku untuk akun baru. Akun dummy yang sudah dibuat beserta perubahan datanya dipertahankan. Pembayaran dan percakapan bertanda DEMO adalah simulasi lokal.'};
    }catch(error){
      const retry=error.name==='SequelizeUniqueConstraintError'||['ER_LOCK_DEADLOCK','ER_LOCK_WAIT_TIMEOUT'].includes(error.original?.code);
      if(!retry||attempt===2)throw error;
    }
  }
}
if(require.main===module)seedCustomerDummy().then(result=>console.log(JSON.stringify(result,null,2))).catch(error=>{console.error(error.message);process.exitCode=1;}).finally(()=>db.sequelize.close());
module.exports={seedCustomerDummy};
