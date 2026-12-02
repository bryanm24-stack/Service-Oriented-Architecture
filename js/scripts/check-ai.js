const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const { settings, generate, providerError } = require('../src/services/aiProvider');
const { requestUpstream } = require('../src/services/upstream');

async function main() {
  const config = settings();
  console.log('Provider:', config.provider, '| Model:', config.model);
  if (process.argv.includes('--models')) {
    if (config.provider !== 'gemini') throw Error('Daftar model ini memerlukan AI_PROVIDER=gemini.');
    const response = await requestUpstream({
      method: 'GET', url: config.baseURL + '/models',
      headers: { 'x-goog-api-key': config.key },
    }, error => providerError(error, config.provider));
    const models = response.data?.models || [];
    for (const model of models) {
      if (model.supportedGenerationMethods?.includes('generateContent')) {
        console.log(model.name.replace(/^models\//, ''));
      }
    }
    if (response.data?.nextPageToken) console.log('Daftar memiliki halaman lanjutan. Periksa pilihan model di Google AI Studio.');
    return;
  }
  const result = await generate(config, {
    system: 'Jawab dengan singkat dalam Bahasa Indonesia.', prompt: 'Balas dengan kata OK.', maxOutput: 512,
  });
  const usage = result.data?.usage;
  const answer = result.data?.choices?.[0]?.message?.content;
  if (!answer || !Number.isSafeInteger(usage?.prompt_tokens) || !Number.isSafeInteger(usage?.completion_tokens))
    throw Error('Provider merespons, tetapi jawaban atau metadata token belum lengkap.');
  console.log('Koneksi berhasil. Jawaban:', answer);
  console.log('Input:', usage.prompt_tokens, '| Output termasuk thinking:', usage.completion_tokens);
}
if (require.main === module) main().catch(error => {
  // Messages from our adapter contain no provider body, authorization header or key.
  console.error(error.expose === true ? error.message : 'Pemeriksaan AI gagal. Periksa konfigurasi dan koneksi server.');
  process.exitCode = 1;
});
module.exports = main;
