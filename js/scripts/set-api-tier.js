require('dotenv').config();
const { User, ApiClient, ApiTier, sequelize } = require('../src/models');

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  const tierName = { basic: 'AI Basic', premium: 'AI Premium' }[process.argv[3]?.toLowerCase()];
  if (!email || typeof tierName !== 'string') {
    throw Error('Gunakan npm run user:tier -- email-akun basic|premium');
  }
  await sequelize.transaction(async transaction => {
    const user = await User.findOne({ where: { email }, transaction, lock: transaction.LOCK.UPDATE });
    if (!user) throw Error('Akun tidak ditemukan.');
    const tier = await ApiTier.findOne({ where: { name: tierName, is_active: true }, transaction });
    if (!tier) throw Error('Tier belum aktif. Periksa migrasi dan konfigurasi API.');
    const client = await ApiClient.findOne({
      where: { user_id: user.id, is_active: true, revoked_at: null },
      order: [['id', 'DESC']], transaction,
    });
    if (!client) throw Error('Buka halaman Kuota & pemakaian untuk menerbitkan API key terlebih dahulu.');
    await client.update({ api_tier_id: tier.id }, { transaction });
  });
  console.log('Tier API tersimpan sebagai ' + tierName + '.');
}

main().catch(error => {
  console.error(error.name === 'Error' ? error.message : 'Gagal memperbarui tier API.');
  process.exitCode = 1;
}).finally(() => sequelize.close());
