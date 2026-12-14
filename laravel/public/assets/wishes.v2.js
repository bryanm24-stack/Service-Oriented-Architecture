(() => {
  'use strict';
  const form = document.querySelector('#wish-form');
  if (!form) return;
  const payment = form.querySelector('#payment_method');
  const method = form.querySelector('#interest_method');
  const manual = form.querySelector('[data-manual-fields]');
  const rate = form.querySelector('[data-rate-field]');
  const result = form.querySelector('[data-wish-preview-result]');
  const descriptions = {
    flat: 'Bunga dihitung dari pokok awal. Angsuran tetap, kecuali penyesuaian pembulatan terakhir.',
    effective: 'Pokok dibagi rata; bunga dihitung dari sisa pinjaman. Angsuran turun setiap bulan.',
    annuity: 'Total angsuran relatif tetap. Porsi bunga menurun dan porsi pokok meningkat.',
    manual: 'Gunakan nominal pokok dan bunga pada tagihan. Perbarui bunga periode yang belum dibayar jika berubah.',
  };
  const sync = () => {
    const installment = payment.value === 'installment';
    manual.hidden = method.value !== 'manual';
    rate.hidden = method.value === 'manual';
    for (const field of manual.querySelectorAll('input')) field.disabled = !installment || method.value !== 'manual';
    form.querySelector('#interest_rate').disabled = !installment || method.value === 'manual';
    method.disabled = !installment;
    form.querySelector('[data-cash-explanation]').hidden = installment;
    form.querySelector('#interest-help').textContent = descriptions[method.value];
    result.replaceChildren();
  };
  payment.addEventListener('change', sync);
  method.addEventListener('change', sync);
  sync();
  const cents = raw => {
    let text = raw.trim();
    if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(text)) text = text.replaceAll('.', '').replace(',', '.');
    else text = text.replace(',', '.');
    if (!/^\d{1,13}(\.\d{1,2})?$/.test(text)) throw Error('Isi harga dan uang muka terlebih dahulu.');
    const [whole, fraction = ''] = text.split('.');
    return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
  };
  const decimal = value => `${value / 100n}.${String(value % 100n).padStart(2, '0')}`;
  const rp = raw => {
    const [whole, fraction] = String(raw).split('.');
    return 'Rp' + whole.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (fraction && fraction !== '00' ? ',' + fraction : '');
  };
  form.querySelector('[data-generate-schedule]').addEventListener('click', () => {
    const body = form.querySelector('[data-manual-rows]');
    if (body.children.length && !confirm('Susun ulang jadwal? Isian jadwal pada form ini akan diganti.')) return;
    try {
      const count = Number(form.querySelector('#tenor_value').value) * (form.querySelector('#tenor_type').value === 'years' ? 12 : 1);
      const principal = cents(form.querySelector('#price').value) - cents(form.querySelector('#down_payment').value || '0');
      if (!Number.isInteger(count) || count < 1 || count > 120 || principal < BigInt(count)) throw Error('Periksa harga, uang muka, dan tenor (maksimal 120 bulan).');
      body.replaceChildren();
      const today = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Jakarta', year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
      const [year, month, day] = today.split('-').map(Number);
      const base = principal / BigInt(count);
      for (let index = 0; index < count; index++) {
        const first = new Date(Date.UTC(year, month + index, 1));
        const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth()+1, 0)).getUTCDate();
        const date = `${first.getUTCFullYear()}-${String(first.getUTCMonth()+1).padStart(2,'0')}-${String(Math.min(day,last)).padStart(2,'0')}`;
        const row = document.createElement('tr');
        const num = row.insertCell(); num.textContent = index+1;
        for (const [key, value] of Object.entries({due_date:date, principal:decimal(index === count-1 ? principal-base*BigInt(count-1) : base), interest:'0.00'})) {
          const field = document.createElement('input');
          field.name = `manual_schedule[${index}][${key}]`; field.value = value; field.required = true;
          field.type = key === 'due_date' ? 'date' : 'text';
          if (key !== 'due_date') field.inputMode = 'decimal';
          field.setAttribute('aria-label', `${key === 'due_date' ? 'Jatuh tempo' : key === 'principal' ? 'Pokok' : 'Bunga'} periode ${index+1}`);
          row.insertCell().append(field);
        }
        body.append(row);
      }
    } catch (error) { result.textContent = error.message; }
  });
  const previewButton = form.querySelector('[data-wish-preview]');
  let version = 0;
  form.addEventListener('input', () => { version++; result.textContent = ''; });
  form.addEventListener('change', () => { version++; result.textContent = ''; });
  previewButton.addEventListener('click', async () => {
    const current = ++version;
    previewButton.disabled = true; result.textContent = 'Menghitung rincian…';
    try {
      const payload = new FormData(form); payload.delete('_method');
      const response = await fetch(form.dataset.previewUrl, {method:'POST',headers:{Accept:'application/json','X-CSRF-TOKEN':form.querySelector('[name="_token"]').value},body:payload,credentials:'same-origin',cache:'no-store'});
      const body = await response.json();
      if (current !== version) return;
      if (!response.ok) throw Error(Object.values(body.errors || {}).flat().join(' ') || body.message || 'Periksa isian rencana dan jadwal.');
      result.replaceChildren();
      const data = body.data;
      for (const [label, value] of [['Total bunga',data.interest_total],['Total pembayaran',data.total_payment]]) {
        const line = document.createElement('div'); line.className='wish-history-row';
        const name=document.createElement('span');name.textContent=label;
        const amount=document.createElement('strong');amount.textContent=rp(value);
        line.append(name,amount); result.append(line);
      }
      const scroll=document.createElement('div');scroll.className='table-scroll';
      const table=document.createElement('table');table.className='data-table';
      const head=table.createTHead().insertRow();
      for (const label of ['Bulan','Pokok','Bunga','Angsuran']) {const th=document.createElement('th');th.textContent=label;head.append(th);}
      const tbody=table.createTBody();
      (data.schedule || []).forEach((entry,index)=>{const row=tbody.insertRow();[index+1,rp(entry.principal_snapshot),rp(entry.interest_snapshot),rp(entry.amount_snapshot)].forEach(value=>{row.insertCell().textContent=value;});});
      scroll.append(table);result.append(scroll);
    } catch (error) { if(current===version)result.textContent=error.message; }
    finally { previewButton.disabled=false; }
  });
})();
