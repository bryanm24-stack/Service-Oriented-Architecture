'use strict';
const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const { createHash } = require('node:crypto');
const db = require('../src/models');
const { hashPassword } = require('../src/utils/password');
const { todayJakarta, addPeriod } = require('../src/services/recurringCalendar');
const recurring = require('../src/services/recurringExecution');
const { quote, buildSchedules, cents } = require('../src/services/wishCalculator');
const PASSWORD = 'DemoSOA2026!';
const ACCOUNTS = [
  { name:'Administrator Demo', email:'admin.soa.demo@example.com', role:'admin' },
  { name:'Kenneth Demo', email:'kenneth.soa.demo@example.com', role:'user' },
  { name:'Dana Demo', email:'dana.soa.demo@example.com', role:'user' },
  { name:'Rafael Demo', email:'rafael.soa.demo@example.com', role:'user' },
];
const uuid = text => {const h=createHash('sha256').update(text).digest('hex');return h.slice(0,8)+'-'+h.slice(8,12)+'-4'+h.slice(13,16)+'-8'+h.slice(17,20)+'-'+h.slice(20,32);};

async function seedDemo({ allowTest=false, asOf=todayJakarta() }={}) {
  if (process.env.NODE_ENV !== 'development' && !allowTest) throw Error('Data demo hanya untuk NODE_ENV=development.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf)) throw Error('Tanggal demo tidak valid.');
  const current=asOf.slice(0,7)+'-01', first=addPeriod(current,'monthly',-2,1);
  const date=(monthOffset,day)=>addPeriod(first,'monthly',monthOffset,day);
  // addPeriod uses the provided anchor; first itself is day 1.
  const at=(ym,day)=>ym.slice(0,7)+'-'+String(Math.min(day,new Date(Date.UTC(+ym.slice(0,4),+ym.slice(5,7),0)).getUTCDate())).padStart(2,'0');
  const counts={ accounts:0, manual_transactions:0, rules:0, wishes:0, orders:0 };
  const hash=await hashPassword(PASSWORD);
  const bundles=[];
  for (const b of [{name:'Demo · Mulai',token_quota:12000,price_idr:'15000.00'},{name:'Demo · Reguler',token_quota:50000,price_idr:'45000.00'},{name:'Demo · Plus',token_quota:120000,price_idr:'90000.00'}]) {
    const [row]=await db.TokenBundle.findOrCreate({where:{name:b.name},defaults:{...b,is_active:true}});bundles.push(row);
  }
  for (const [profileIndex, account] of ACCOUNTS.entries()) {
    let user=await db.User.scope('withPassword').findOne({where:{email:account.email},paranoid:false});
    if (user && (user.name!==account.name || user.role!==account.role || user.deletedAt))
      throw Error('Alamat akun demo sudah dipakai atau diubah: '+account.email+'. Data akun tersebut tidak ditimpa.');
    if (!user) { user=await db.User.create({...account,password:hash});counts.accounts++; }
    await db.sequelize.transaction(async transaction => {
      await db.User.findByPk(user.id,{transaction,lock:transaction.LOCK.UPDATE});
      const ensure = async (model,where,values) => {
        let row=await model.findOne({where,paranoid:false,transaction});
        if (row) return {row,created:false};
        row=await model.create({...values,...where},{transaction});return {row,created:true};
      };
      let wallet=await db.TokenWallet.findByPk(user.id,{transaction,lock:transaction.LOCK.UPDATE});
      if(!wallet)wallet=await db.TokenWallet.create({user_id:user.id,balance:'0',available_tokens:'0',reserved_tokens:'0'},{transaction});
      const event='demo:v2:welcome:'+user.id;
      if(!await db.TokenLedger.findOne({where:{event_key:event},transaction})) {
        const next=BigInt(wallet.available_tokens)+10000n;
        await wallet.update({available_tokens:String(next),balance:String(next)},{transaction});
        await db.TokenLedger.create({user_id:user.id,event_key:event,entry_type:'credit',status:'completed',amount:'10000',available_after:String(next),reserved_after:String(wallet.reserved_tokens),balance_after:String(next),reason:'demo_seed'},{transaction});
      }
      const categories={};
      for(const name of ['Gaji','Pendapatan bisnis','Hunian','Listrik & air','Konsumsi','Transportasi','Langganan','Belanja','Kesehatan','Wishlist/Cicilan'])
        categories[name]=(await ensure(db.Category,{user_id:user.id,name},{icon:'grid'})).row;
      await ensure(db.ManualAccount,{user_id:user.id},{name:'Rekening utama',opening_balance:profileIndex===2?'3000000.00':'1500000.00'});
      const manual=async(key,type,amount,category,note,businessDate)=>{
        if(businessDate>asOf)return null;
        const result=await ensure(db.Transaction,{id_user:user.id,demo_key:'v2:'+key},{type,nominal:amount,id_category:categories[category].id,catatan:note,
          createdAt:new Date(businessDate+'T12:00:00+07:00'),recorded_at:new Date()});
        if(result.created)counts.manual_transactions++;return result.row;
      };
      const multiplier=profileIndex===2?2:1;
      for(let m=0;m<3;m++) {
        const month=date(m,1),prefix=month.slice(0,7);
        for(const [key,amount,category,note,day]of [
          ['groceries','275500.50','Konsumsi','Belanja kebutuhan rumah',4],['transport','125000.00','Transportasi','Transportasi mingguan',6],
          ['lunch','45000.00','Konsumsi','Makan siang',8],['health','85000.00','Kesehatan','Vitamin dan kebutuhan kesehatan',11],
          ['market','168750.25','Belanja','Perlengkapan rumah',16],['coffee','28500.00','Konsumsi','Kopi dan makan ringan',19],
          ['transport2','96000.00','Transportasi','Transportasi akhir bulan',23],['family','240000.00','Konsumsi','Makan bersama keluarga',26]])
          await manual(prefix+':'+key,'expense',amount,category,note,at(month,day));
        await manual(prefix+':business','income',String(750000*multiplier)+'.00','Pendapatan bisnis','Pendapatan penjualan usaha',at(month,9));
      }
      const rules=[
        {key:'salary',name:profileIndex===2?'Pendapatan operasional bisnis':'Gaji bulanan',type:'income',amount:profileIndex===2?'8500000.00':'5000000.00',category:profileIndex===2?'Pendapatan bisnis':'Gaji',day:1,interval:'monthly',interval_every:1},
        {key:'rent',name:'Sewa tempat tinggal',type:'expense',amount:'1250000.00',category:'Hunian',day:3,interval:'monthly',interval_every:1},
        {key:'electric',name:'Token listrik',type:'expense',amount:'500000.00',category:'Listrik & air',day:10,interval:'monthly',interval_every:2},
        {key:'subscription',name:'Langganan penyimpanan',type:'expense',amount:'49000.00',category:'Langganan',day:7,interval:'monthly',interval_every:1},
        {key:'weekly-sales',name:'Penjualan akhir pekan',type:'income',amount:'350000.00',category:'Pendapatan bisnis',day:5,interval:'weekly',interval_every:1},
      ];
      for(const rule of rules){
        const start=at(first,rule.day);
        const result=await ensure(db.RecurringCost,{user_id:user.id,demo_key:'v2:'+rule.key},{name:rule.name,type:rule.type,amount:rule.amount,
          category_id:categories[rule.category].id,execution_mode:'automatic',interval:rule.interval,interval_every:rule.interval_every,
          start_date:start,next_due_date:start,due_day:rule.day,status:'active'});
        if(result.created)counts.rules++;
        if(result.row.status==='active'&&!result.row.deletedAt) {
          let n=0;do{await recurring.advance(result.row,asOf,recurring.BATCH_SIZE,transaction);n++;}
          while(result.row.next_due_date<=asOf && n<20);
        }
      }
      const paused = await ensure(db.RecurringCost,{user_id:user.id,demo_key:'v2:paused'},{name:'Anggaran iklan sementara',type:'expense',amount:'300000.00',category_id:categories['Pendapatan bisnis'].id,
        execution_mode:'automatic',interval:'monthly',interval_every:3,start_date:current,next_due_date:addPeriod(current,'monthly',3,1),due_day:1,status:'paused',stopped_on:asOf});
      if(paused.created)counts.rules++;
      for(const w of [{key:'laptop',name:'Laptop kerja',price:'12000000.00',payment_method:'installment',down_payment:'2400000.00',tenor_months:12,interest_rate:0},
        {key:'vacation',name:'Liburan keluarga',price:'4500000.00',payment_method:'cash'},
        {key:'chair',name:'Kursi kerja',price:'1800000.00',payment_method:'cash'}]) {
        const data=quote({...w,down_payment:w.down_payment||'0'});
        const result=await ensure(db.Wish,{user_id:user.id,demo_key:'v2:'+w.key},{name:w.name,price:data.price,payment_method:w.payment_method,
          down_payment:data.down_payment,tenor_months:data.tenor_months,installment_amount:data.installment_amount,interest_rate:data.interest_rate,interest_total:data.interest_total,status:'planned',createdAt:new Date((w.key==='laptop'?addPeriod(current,'monthly',-1,1):current)+'T12:00:00+07:00')});
        if(result.created){counts.wishes++;
          if(w.payment_method==='installment')await db.InstallmentSchedule.bulkCreate(buildSchedules(result.row.id_wish,12,cents(data.total_installment),addPeriod(current,'monthly',-1,1)),{transaction});
        }
        if(w.key==='laptop'&&result.created){
          const down=await manual('laptop-dp','expense','2400000.00','Wishlist/Cicilan','Uang muka: Laptop kerja',at(addPeriod(current,'monthly',-1,1),2));
          if(down)await db.WishPayment.create({wish_id:result.row.id_wish,user_id:user.id,payment_type:'down_payment',transaction_id:down.id_transaction,
            amount:'2400000.00',idempotency_key:'demo:v2:laptop-dp:'+user.id,createdAt:down.createdAt},{transaction});
          const schedule=await db.InstallmentSchedule.findOne({where:{wish_id:result.row.id_wish,period_number:1},transaction});
          const firstInstallment=await manual('laptop-first-installment','expense',schedule.amount_snapshot,'Wishlist/Cicilan','Cicilan 1: Laptop kerja',at(current,5));
          if(firstInstallment){
            await db.WishPayment.create({wish_id:result.row.id_wish,user_id:user.id,payment_type:'installment',installment_id:schedule.id_installment,
              transaction_id:firstInstallment.id_transaction,amount:schedule.amount_snapshot,idempotency_key:'demo:v2:laptop-1:'+user.id,createdAt:firstInstallment.createdAt},{transaction});
            await schedule.update({status:'paid',transaction_id:firstInstallment.id_transaction},{transaction});
          }
        }
        if(w.key==='chair'&&result.created){
          const expense=await manual('paid-chair','expense','1800000.00','Wishlist/Cicilan','Pembelian cash: Kursi kerja',at(current,2));
          if(expense){await db.WishPayment.create({wish_id:result.row.id_wish,user_id:user.id,payment_type:'cash',transaction_id:expense.id_transaction,amount:'1800000.00',idempotency_key:'demo:v2:chair:'+user.id,createdAt:expense.createdAt},{transaction});
            await result.row.update({status:'paid',paid_transaction_id:expense.id_transaction},{transaction});}
        }
      }
      for(let m=0;m<3;m++){
        const month=date(m,1),[y,mo]=month.split('-').map(Number);
        const result=await ensure(db.Budget,{user_id:user.id,year:y,month:mo},{});
        if(result.created)await db.BudgetCategory.bulkCreate([
          ['Hunian','1500000.00'],['Listrik & air','600000.00'],['Konsumsi','1250000.00'],['Transportasi','500000.00'],['Langganan','150000.00'],['Belanja','750000.00'],['Kesehatan','350000.00']
        ].map(([category,amount])=>({budget_id:result.row.budget_id,category_id:categories[category].id,allocated_amount:amount})),{transaction});
      }
      for(const g of [{name:'Dana darurat',amount_target:'15000000.00',amount_saved:'4500000.00',target_month:addPeriod(current,'monthly',8,1).slice(0,7)},
        {name:'Modal usaha',amount_target:'10000000.00',amount_saved:'2500000.00',target_month:addPeriod(current,'monthly',6,1).slice(0,7)}])
        await ensure(db.SavingsGoal,{user_id:user.id,name:g.name},g);
      for(const [i,status]of ['failed','cancelled','expired'].entries()){
        const id='SOA-'+uuid('demo:v2:'+user.id+':'+i);
        const result=await ensure(db.TokenPurchase,{order_id:id},{user_id:user.id,token_bundle_id:bundles[i].id,idempotency_key:'demo:v2:'+i,status,
          bundle_name_snapshot:bundles[i].name,price_idr_snapshot:bundles[i].price_idr,token_quota_snapshot:bundles[i].token_quota,currency:'IDR'});
        if(result.created)counts.orders++;
      }
    });
  }
  return {as_of:asOf,counts,accounts:ACCOUNTS.map(a=>({email:a.email,role:a.role})),password:PASSWORD,note:'Kuota awal demo 10.000 berasal dari ledger demo_seed, bukan pembayaran Midtrans.'};
}
if(require.main===module)seedDemo().then(result=>console.log(JSON.stringify(result,null,2))).catch(e=>{console.error(e.message);process.exitCode=1;}).finally(()=>db.sequelize.close());
module.exports={seedDemo,ACCOUNTS,PASSWORD};
