require('dotenv').config();
const { User, sequelize } = require('../src/models');
(async () => {
  const email = (process.argv[2] || '').trim().toLowerCase();
  if (!email || process.argv.length !== 3)
    throw Error('Pemakaian: npm run user:admin -- email-akun-yang-dipercaya');
  const id = await sequelize.transaction(async transaction => {
    const user = await User.findOne({ where: { email }, transaction, lock: transaction.LOCK.UPDATE });
    if (!user) throw Error('Daftarkan akun melalui aplikasi terlebih dahulu.');
    if (user.banned_at) throw Error('Buka blokir pengguna sebelum mengubah peran.');
    await user.update({ role: 'admin' }, { transaction });
    return user.id;
  });
  console.log('Role admin disimpan untuk user ID ' + id + '.');
})()
  .catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  })
  .finally(() => sequelize.close());
