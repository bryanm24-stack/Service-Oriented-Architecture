// Bound credential guessing per authenticated owner; one-process local deployment.
const attempts=new Map();const WINDOW=15*60*1000,MAX=5;
module.exports=(req,res,next)=>{
  const now=Date.now(),id=req.user.id;
  for(const [key,entry]of attempts)if(entry.until<=now)attempts.delete(key);
  const entry=attempts.get(id)||{count:0,until:now+WINDOW};
  if(entry.count>=MAX)return res.status(429).set('Retry-After',String(Math.ceil((entry.until-now)/1000))).json({msg:'Terlalu banyak percobaan ganti password. Coba lagi setelah 15 menit.'});
  entry.count++;attempts.set(id,entry);next();
};
