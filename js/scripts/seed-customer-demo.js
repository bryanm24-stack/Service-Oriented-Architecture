'use strict';
const path=require('node:path');
require('dotenv').config({path:path.join(__dirname,'../.env')});
const {createHash}=require('node:crypto');
const db=require('../src/models');
const {hashPassword}=require('../src/utils/password');
const {EMAIL,marker}=require('../src/services/demoCustomer');
const {todayJakarta,addPeriod}=require('../src/services/recurringCalendar');
const {quote,buildSchedules}=require('../src/services/wishCalculator');
const {toCents}=require('../src/utils/money');
const PASSWORD='12345678';
const uuid=text=>{const h=createHash('sha256').update(text).digest('hex');return h.slice(0,8)+'-'+h.slice(8,12)+'-4'+h.slice(13,16)+'-8'+h.slice(17,20)+'-'+h.slice(20,32);};
async function seedCustomerDemo({allowTest=false,asOf=todayJakarta()}={}) {
  const isolatedTest=allowTest && process.env.NODE_ENV==='test' && /^soa_test_/.test(process.env.DB_NAME||'');
  if(process.env.NODE_ENV!=='development' && !isolatedTest)throw Error('Customer dummy hanya untuk development atau database pengujian terisolasi.');
  if((process.env.MIDTRANS_ENVIRONMENT||'sandbox')!=='sandbox')throw Error('Seeder dummy hanya boleh dijalankan pada environment pembayaran sandbox.');
  const parsed=new Date(asOf+'T00:00:00Z');
  if(!/^20\d{2}-\d{2}-\d{2}$/.test(asOf)||!Number.isFinite(parsed.getTime())||parsed.toISOString().slice(0,10)!==asOf)throw Error('Tanggal dummy tidak valid.');
  const hash=await hashPassword(PASSWORD);
  const execute=()=>db.sequelize.transaction(async transaction=>{
    const existing=await db.User.scope('withPassword').findOne({where:{email:EMAIL},paranoid:false,transaction,lock:transaction.LOCK.UPDATE});
    if(existing){
      const proof=await db.TokenLedger.findOne({where:{user_id:existing.id,event_key:marker(existing.id),reason:'customer_demo_seed'},transaction});
      if(!proof||existing.role!=='user'||existing.deletedAt||existing.banned_at)throw Error('Email customer dummy sudah digunakan atau akun dibatasi. Akun tersebut tidak diubah.');
      return {created:false,email:EMAIL,user_id:existing.id,note:'Data dan password yang sudah ada dipertahankan. Tidak ada tambahan data.'};
    }
    const user=await db.User.create({name:'Customer Demo Baru',email:EMAIL,password:hash,role:'user',theme:'system'},{transaction});
    const options={transaction};
    const category={};
    for(const name of ['Gaji','Usaha sampingan','Konsumsi','Transportasi','Hunian','Belanja','Kesehatan','Wishlist/Cicilan','Langganan'])category[name]=await db.Category.create({name,user_id:user.id,icon:'grid'},options);
    const current=asOf.slice(0,7)+'-01';
    const date=(offset,day)=>{
      const month=addPeriod(current,'monthly',offset,1);const max=new Date(Date.UTC(+month.slice(0,4),+month.slice(5,7),0)).getUTCDate();
      return month.slice(0,7)+'-'+String(Math.min(day,max)).padStart(2,'0');
    };
    const stamp=day=>new Date(day+'T00:00:00+07:00');
    let transactions=0;
    const record=async(key,type,amount,cat,note,day)=>{
      if(day>asOf)return null;
      transactions++;
      return db.Transaction.create({id_user:user.id,id_category:category[cat].id,demo_key:'customer-v1:'+key,type,nominal:amount,catatan:'[DEMO] '+note,createdAt:stamp(day),recorded_at:stamp(day)},options);
    };
    for(let m=-2;m<=0;m++){
      const period=date(m,1).slice(0,7);
      await record(period+':salary','income','7500000.00','Gaji','Gaji bulanan',date(m,1));
      await record(period+':business','income','1250000.00','Usaha sampingan','Pendapatan desain lepas',date(m,7));
      for(const [key,day,amount,cat,note] of [
        ['rent',2,'1600000.00','Hunian','Sewa tempat tinggal'],['groceries',3,'450500.50','Konsumsi','Belanja kebutuhan bulanan'],
        ['transport',5,'175000.00','Transportasi','Transportasi kerja'],['lunch',8,'65000.00','Konsumsi','Makan siang'],
        ['health',10,'125000.00','Kesehatan','Kebutuhan kesehatan'],['shopping',12,'289900.00','Belanja','Perlengkapan rumah'],
        ['subscription',14,'59000.00','Langganan','Langganan penyimpanan'],['groceries2',19,'325000.00','Konsumsi','Belanja kebutuhan mingguan'],
        ['transport2',23,'150000.00','Transportasi','Transportasi akhir bulan'],['dinner',26,'180000.00','Konsumsi','Makan bersama keluarga']])
        await record(period+':'+key,'expense',amount,cat,note,date(m,day));
    }
    const createWish=async(key,name,price,method='cash',extra={})=>{
      const q=quote({name,price,payment_method:method,down_payment:'0',...extra});
      const wish=await db.Wish.create({user_id:user.id,demo_key:'customer-v1:'+key,name,price:q.price,payment_method:method,down_payment:q.down_payment,tenor_months:q.tenor_months,installment_amount:q.installment_amount,interest_method:q.interest_method,interest_rate:q.interest_rate,interest_total:q.interest_total,status:'planned',createdAt:stamp(date(-2,1))},options);
      const schedules=method==='installment'?await db.InstallmentSchedule.bulkCreate(buildSchedules(wish.id_wish,q.tenor_months,q,date(-1,1)),options):[];
      return {wish,schedules};
    };
    let savings=0;
    const save=async(wish,key,amount,day,direction='deposit')=>{savings++;return db.WishSaving.create({wish_id:wish.id_wish,user_id:user.id,direction,amount,note:'Alokasi dana dummy',idempotency_key:'customer-demo:v1:'+key,createdAt:stamp(day)},options);};
    const laptop=(await createWish('cash-saving','Laptop kerja','6000000')).wish;
    await save(laptop,'laptop-a','1500000',date(-2,5));await save(laptop,'laptop-b','1000000',date(-1,5));await save(laptop,'laptop-c','500000',current);
    const camera=(await createWish('cash-ready','Kamera perjalanan','3500000')).wish;
    await save(camera,'camera-a','2000000',date(-1,3));await save(camera,'camera-b','1500000',current);
    const chair=(await createWish('cash-purchased','Kursi kerja','1800000')).wish;
    await save(chair,'chair-a','1000000',date(-1,2));await save(chair,'chair-b','800000',date(-1,4));
    const chairTx=await record('chair-purchase','expense','1800000','Wishlist/Cicilan','Pembelian tunai: Kursi kerja',date(-1,6));
    await db.WishPayment.create({wish_id:chair.id_wish,user_id:user.id,payment_type:'cash',transaction_id:chairTx.id_transaction,amount:'1800000',idempotency_key:'customer-demo:v1:chair-purchased',createdAt:chairTx.createdAt},options);
    await chair.update({status:'paid',paid_transaction_id:chairTx.id_transaction},options);
    const items=[
      ['flat','Ponsel kerja','4800000',{down_payment:'1200000',tenor_months:12,interest_rate:6,interest_method:'flat'}],
      ['effective','Peralatan usaha','7200000',{down_payment:'1200000',tenor_months:12,interest_rate:12,interest_method:'effective'}],
      ['annuity','Mesin kopi','6000000',{down_payment:'0',tenor_months:12,interest_rate:12,interest_method:'annuity'}],
      ['manual','Meja kerja','2400000',{down_payment:'0',tenor_months:3,interest_method:'manual',manual_schedule:[
        {due_date:date(0,5),principal:'800000',interest:'40000'},
        {due_date:date(1,5),principal:'800000',interest:'30000'},
        {due_date:date(2,5),principal:'800000',interest:'20000'},
      ]}],
    ];
    for(const [key,name,price,extra] of items){
      const {wish,schedules}=await createWish(key,name,price,'installment',extra);
      if(toCents(wish.down_payment)>0n){
        const tx=await record(key+':dp','expense',wish.down_payment,'Wishlist/Cicilan','Uang muka: '+name,date(-1,2));
        await db.WishPayment.create({wish_id:wish.id_wish,user_id:user.id,payment_type:'down_payment',transaction_id:tx.id_transaction,amount:wish.down_payment,idempotency_key:'customer-demo:v1:'+key+':dp',createdAt:tx.createdAt},options);
      }
      const first=schedules[0];
      if(first.due_date<=asOf){
        const tx=await record(key+':first','expense',first.amount_snapshot,'Wishlist/Cicilan','Cicilan 1: '+name,first.due_date);
        await db.WishPayment.create({wish_id:wish.id_wish,user_id:user.id,payment_type:'installment',installment_id:first.id_installment,transaction_id:tx.id_transaction,amount:first.amount_snapshot,idempotency_key:'customer-demo:v1:'+key+':first',createdAt:tx.createdAt},options);
        await first.update({status:'paid',transaction_id:tx.id_transaction},options);
      }
    }
    // Future templates cannot add due transactions during this seed run.
    const upcoming=addPeriod(asOf,'monthly',1,Number(asOf.slice(-2)));
    for(const [key,name,type,amount,cat,mode] of [
      ['salary','Gaji bulanan berikutnya','income','7500000','Gaji','automatic'],
      ['internet','Internet rumah','expense','350000','Langganan','confirmation'],
      ['cloud','Penyimpanan cloud','expense','59000','Langganan','automatic']]){
      await db.RecurringCost.create({user_id:user.id,category_id:category[cat].id,demo_key:'customer-v1:'+key,name,type,amount,interval:'monthly',execution_mode:mode,interval_every:1,start_date:upcoming,next_due_date:upcoming,due_day:Number(upcoming.slice(-2)),status:'active'},options);
    }
    const bundle=await db.TokenBundle.create({name:'[DEMO] Paket customer lokal',price_idr:'15000',token_quota:10000,is_active:false},options);
    for(const [index,status] of ['cancelled','expired','failed'].entries())await db.TokenPurchase.create({order_id:'SOA-'+uuid('customer-demo:v1:'+user.id+':'+status),user_id:user.id,token_bundle_id:bundle.id,idempotency_key:'customer-demo:v1:order:'+index,status,bundle_name_snapshot:bundle.name,price_idr_snapshot:bundle.price_idr,token_quota_snapshot:bundle.token_quota,currency:'IDR'},options);
    let available=50000n;
    const ledger=async(event,type,amount,held,time,reason)=>db.TokenLedger.create({user_id:user.id,event_key:event,entry_type:type,status:'completed',amount:String(amount),available_after:String(available),balance_after:String(available),reserved_after:String(held),reason,createdAt:time,updatedAt:time},options);
    const start=stamp(date(-2,1));
    await ledger(marker(user.id),'credit',available,0n,start,'customer_demo_seed');
    const chats=[
      ['Bagaimana cara mulai menabung untuk laptop kerja?', 'Contoh simulasi: tetapkan target Rp6.000.000, catat setoran bertahap, lalu konfirmasi pembelian setelah dana cukup. Setoran bukan pengeluaran. Pada data contoh, laptop memiliki tabungan Rp3.000.000 dan kekurangan Rp3.000.000.',420,180],
      ['Apa perbedaan tabungan Wish dan pengeluaran?', 'Contoh simulasi: tabungan Wish mencatat alokasi dana. Pengeluaran baru masuk saat barang sudah dibeli dan dikonfirmasi. Membeli kursi Rp1.800.000 dicatat satu kali walaupun tabungannya berasal dari dua setoran.',360,160],
      ['Mengapa angsuran efektif bisa menurun?', 'Contoh simulasi: pokok dibagi per bulan, sedangkan bunga dihitung dari sisa pokok. Semakin kecil sisa pinjaman, semakin kecil bunga bulanan. Periksa rincian pada Wish Peralatan usaha.',510,240],
      ['Kapan kamera perjalanan dapat dibeli?', 'Contoh simulasi: target kamera Rp3.500.000 telah memiliki alokasi Rp3.500.000. Setelah benar-benar membeli, konfirmasikan harga aktual pada halaman Wish agar pengeluaran dicatat satu kali.',310,140],
      ['Bagaimana mencatat bunga yang berubah sesuai tagihan?', 'Contoh simulasi: gunakan metode Sesuai tagihan. Perbarui bunga pada jadwal yang belum dibayar berdasarkan nominal tagihan. Riwayat pembayaran yang sudah dicatat tetap dipertahankan.',450,210],
      ['Apakah data chat ini memakai provider AI sungguhan?', 'Ini riwayat simulasi untuk pengujian tampilan. Tidak ada permintaan ke provider AI atau pembayaran Midtrans ketika data dummy dibuat. Kuota awal berasal dari kredit demo yang tercatat pada ledger.',280,130],
    ];
    let totalUsage=0;
    for(const [i,[question,answer,input,output]] of chats.entries()){
      const time=new Date(stamp(asOf).getTime()-(chats.length-i)*86400000);
      const used=input+output,reserve=used+300,key='customer-demo:v1:chat:'+i;
      const payload={fixture_version:1,chat_id:uuid('customer-demo:chat:'+user.id+':'+i),period:new Date(time.getTime()+7*3600000).toISOString().slice(0,7),question,answer};
      const usage=await db.AIUsage.create({user_id:user.id,idempotency_key:key,prompt_hash:createHash('sha256').update(JSON.stringify(payload)).digest('hex'),provider:'demo',model:'customer-fixture-v1',status:'completed',reserved_tokens:reserve,input_tokens:input,output_tokens:output,provider_total_tokens:used,actual_tokens:used,response_text:JSON.stringify(payload),dispatch_started_at:time,reservation_expires_at:new Date(time.getTime()+900000),completed_at:new Date(time.getTime()+1000),createdAt:time,updatedAt:new Date(time.getTime()+1000)},options);
      available-=BigInt(reserve);await ledger(`ai:${usage.id}:reserve`,'reserve',reserve,reserve,time,'demo_ai_reservation');
      available+=BigInt(reserve-used);totalUsage+=used;
      await ledger(`ai:${usage.id}:debit`,'debit',used,0,new Date(time.getTime()+1000),'demo_ai_usage');
      await ledger(`ai:${usage.id}:release`,'release',reserve-used,0,new Date(time.getTime()+1000),'demo_unused_reservation');
    }
    const failedTime=new Date(stamp(asOf).getTime()-3600000),hold=1000;
    const failed=await db.AIUsage.create({user_id:user.id,idempotency_key:'customer-demo:v1:failed',prompt_hash:createHash('sha256').update('demo-rejection').digest('hex'),provider:'demo',model:'customer-fixture-v1',status:'failed',reserved_tokens:hold,input_tokens:null,output_tokens:null,actual_tokens:null,error_code:'DEMO_PROVIDER_REJECTED',reservation_expires_at:new Date(failedTime.getTime()+900000),completed_at:new Date(failedTime.getTime()+1000),createdAt:failedTime,updatedAt:failedTime},options);
    available-=BigInt(hold);await ledger(`ai:${failed.id}:reserve`,'reserve',hold,hold,failedTime,'demo_ai_reservation');available+=BigInt(hold);
    await ledger(`ai:${failed.id}:release`,'release',hold,0,new Date(failedTime.getTime()+1000),'demo_rejected_release');
    await db.TokenLedger.update({status:'failed'},{where:{event_key:`ai:${failed.id}:reserve`},transaction});
    await db.TokenWallet.create({user_id:user.id,balance:String(available),available_tokens:String(available),reserved_tokens:'0'},options);
    return {created:true,email:EMAIL,initial_password:PASSWORD,user_id:user.id,as_of:asOf,transactions,wishes:7,savings,recurring_rules:3,simulated_ai_completed:chats.length,simulated_ai_failed:1,token_credit:50000,token_used:totalUsage,token_available:Number(available),provider_calls:0};
  });
  for(let attempt=0;attempt<3;attempt++){
    try{return await execute();}catch(error){
      const retry=error.name==='SequelizeUniqueConstraintError'||['ER_LOCK_DEADLOCK','ER_LOCK_WAIT_TIMEOUT'].includes(error.original?.code);
      if(!retry||attempt===2)throw error;
    }
  }
}
if(require.main===module)seedCustomerDemo().then(result=>console.log(JSON.stringify(result,null,2))).catch(error=>{console.error(error.message);process.exitCode=1;}).finally(()=>db.sequelize.close());
module.exports={seedCustomerDemo,EMAIL,PASSWORD};
