const { requestUpstream } = require('./upstream');
const httpError = require('../utils/httpError');

const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta';

function settings() {
  // Existing installations without AI_PROVIDER keep their explicit provider config.
  const provider = process.env.AI_PROVIDER ||
    (process.env.AI_PROVIDER_BASE_URL ? 'openai-compatible' : 'gemini');
  if (!['gemini', 'openai-compatible'].includes(provider))
    throw httpError(503, 'AI_PROVIDER harus gemini atau openai-compatible.');
  const gemini = provider === 'gemini';
  const key = gemini ? process.env.GEMINI_API_KEY : process.env.AI_PROVIDER_API_KEY;
  if (!key?.trim()) throw httpError(503, gemini
    ? 'Gemini belum dikonfigurasi. Isi GEMINI_API_KEY pada js/.env, lalu restart server API.'
    : 'Layanan AI belum dikonfigurasi. Isi AI_PROVIDER_API_KEY pada js/.env.');
  const model = gemini ? (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite') :
    (process.env.AI_MODEL || 'gpt-4o-mini');
  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/.test(model))
    throw httpError(503, 'Nama model AI pada js/.env tidak valid.');
  const baseURL = (gemini ? (process.env.GEMINI_BASE_URL || GEMINI_URL) :
    (process.env.AI_PROVIDER_BASE_URL || 'https://api.openai.com/v1')).replace(/\/+$/, '');
  let url;
  try { url = new URL(baseURL); } catch { throw httpError(503, 'Alamat server AI tidak valid.'); }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.username || url.password || url.search || url.hash ||
      (url.protocol !== 'https:' && !(local && url.protocol === 'http:')))
    throw httpError(503, 'Alamat server AI harus HTTPS atau server pengujian lokal.');
  return { provider, key: key.trim(), model, baseURL };
}

function providerError(error, provider) {
  const status = Number(error.response?.status);
  const detail = error.response?.data?.error;
  const reasons = Array.isArray(detail?.details) ? detail.details.map(item => item.reason) : [];
  const name = provider === 'gemini' ? 'Gemini' : 'Provider AI';
  const timeout = status === 408 || status === 504 || ['ECONNABORTED','ETIMEDOUT','ERR_CANCELED'].includes(error.code);
  const rejected = (!timeout && status >= 400 && status < 500) ||
    ['ECONNREFUSED','ENOTFOUND','EAI_AGAIN'].includes(error.code);
  let message = name + ' tidak memberikan hasil yang dapat dipastikan. Periksa riwayat kuota sebelum mencoba lagi.';
  if (rejected) message = name + ' menolak permintaan. Periksa konfigurasi provider pada js/.env.';
  if (status === 400) message = reasons.includes('API_KEY_INVALID')
    ? 'API key Gemini tidak valid. Salin ulang key dari Google AI Studio ke GEMINI_API_KEY, lalu restart server API.'
    : name + ' menolak parameter permintaan. Periksa nama model dan pengaturannya pada js/.env.';
  if (status === 401 || status === 403) message = provider === 'gemini'
    ? 'Gemini menolak API key atau izin project. Periksa key dan akses Generative Language API di Google AI Studio.'
    : 'Provider AI menolak API key atau izin project. Periksa AI_PROVIDER_API_KEY pada js/.env.';
  if (status === 404) message = 'Model ' + name + ' tidak tersedia untuk project ini. Periksa nama model pada js/.env.';
  if (status === 429) message = provider === 'gemini'
    ? 'Kuota atau batas permintaan Gemini tercapai. Periksa Usage di Google AI Studio, lalu tunggu kuota tersedia.'
    : 'Kuota atau batas permintaan provider AI tercapai. Periksa penggunaan provider.';
  const mapped = new Error(message);
  mapped.status = timeout ? 504 : status === 429 ? 429 : 502;
  if (status === 429) {
    const retry = Number(error.response?.headers?.['retry-after']);
    mapped.retryAfter = Number.isSafeInteger(retry) && retry > 0 ? retry : 60;
  }
  mapped.expose = true;
  mapped.definitive = rejected;
  mapped.ambiguous = !rejected;
  return mapped;
}

// Return the existing controller's usage format, so wallet/ledger semantics stay shared.
// Google reports candidate and thinking tokens separately. Sum them exactly once.
function normalizeGemini(body) {
  const candidate = body?.candidates?.[0];
  const parts = candidate?.content?.parts;
  const text = Array.isArray(parts)
    ? parts.filter(part => !part.thought && typeof part.text === 'string').map(part => part.text).join('')
    : undefined;
  const meta = body?.usageMetadata;
  if (!meta) return { choices: [{ message: { content: text } }] };
  const tokens = value => Number.isSafeInteger(value) && value >= 0 ? value : NaN;
  const thinking = tokens(meta.thoughtsTokenCount ?? 0);
  const output = tokens(meta.candidatesTokenCount) + thinking;
  let answer = text;
  if (answer && candidate?.finishReason === 'MAX_TOKENS') {
    answer += '\n\nJawaban terpotong karena batas output. Pilih Rinci untuk permintaan berikutnya.';
  }
  if (!answer && Number.isSafeInteger(output) && tokens(meta.promptTokenCount) >= 0) {
    answer = candidate?.finishReason === 'MAX_TOKENS'
      ? 'Gemini mencapai batas output sebelum menyelesaikan jawaban. Pilih panjang jawaban Rinci untuk permintaan berikutnya.'
      : 'Gemini tidak menghasilkan teks jawaban. Ubah pertanyaan pada permintaan berikutnya. Pemakaian token tercatat sesuai respons provider.';
  }
  return {
    choices: [{ message: { content: answer } }],
    usage: {
      prompt_tokens: meta.promptTokenCount,
      completion_tokens: output,
      total_tokens: meta.totalTokenCount,
      completion_tokens_details: { reasoning_tokens: thinking },
      prompt_tokens_details: { cached_tokens: meta.cachedContentTokenCount },
    },
  };
}

async function generate(config, { system, prompt, maxOutput }) {
  if (config.provider === 'gemini') {
    const response = await requestUpstream({
      method: 'POST',
      url: config.baseURL + '/models/' + encodeURIComponent(config.model) + ':generateContent',
      headers: { 'x-goog-api-key': config.key },
      data: {
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { maxOutputTokens: maxOutput },
      },
    }, error => providerError(error, config.provider));
    return { data: normalizeGemini(response.data) };
  }
  return requestUpstream({
    method: 'POST', url: config.baseURL + '/chat/completions',
    headers: { Authorization: 'Bearer ' + config.key },
    data: { model: config.model, messages: [{role:'system',content:system},{role:'user',content:prompt}],
      max_tokens: maxOutput, temperature: 0.3 },
  }, error => providerError(error, config.provider));
}

module.exports = { settings, generate, normalizeGemini, providerError };
