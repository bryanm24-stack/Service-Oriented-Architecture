'use strict';
(() => {
    const form = document.getElementById('automatic-recurring-form');
    if (!form) return;
    const button = document.getElementById('automatic-preview-button');
    const result = document.getElementById('automatic-preview-results');
    const units = {daily:'hari', weekly:'minggu', monthly:'bulan', yearly:'tahun'};
    const money = value => {
        let text = String(value || '0').trim();
        if (/^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(text)) text=text.replace(/\./g,'').replace(',','.');
        else if (/^\d+,\d{1,2}$/.test(text)) text=text.replace(',','.');
        if (!/^\d{1,13}(?:\.\d{1,2})?$/.test(text)) return '—';
        const [whole, decimal='00']=text.split('.');
        return 'Rp'+whole.replace(/\B(?=(\d{3})+(?!\d))/g,'.')+(decimal.padEnd(2,'0')==='00'?'':','+decimal.padEnd(2,'0'));
    };
    const day = value => {
        const [y,m,d] = value.split('-');
        return d+' '+['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'][Number(m)-1]+' '+y;
    };
    const sync = () => {
        const type = form.querySelector('[name="type"]:checked')?.value;
        document.querySelector('[data-rec-name]').textContent=form.elements.name.value.trim() || (type==='income'?'Pemasukan baru':'Pengeluaran baru');
        document.querySelector('[data-rec-amount]').textContent=money(form.elements.amount.value);
        document.querySelector('[data-rec-frequency]').textContent='Setiap '+(form.elements.interval_every.value || '1')+' '+units[form.elements.interval.value];
        form.elements.name.placeholder=type==='income'?'Contoh: Gaji bulanan':'Contoh: Listrik bulanan';
    };
    form.addEventListener('input',sync);form.addEventListener('change',sync);sync();
    button.addEventListener('click', async () => {
        if (!form.reportValidity()) return;
        button.disabled=true;button.textContent='Memuat jadwal…';result.textContent='';
        const values=Object.fromEntries(new FormData(form));delete values._method;delete values._token;
        try {
            const response=await fetch(form.dataset.previewUrl, {method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json','X-CSRF-TOKEN':form.querySelector('[name="_token"]').value},body:JSON.stringify(values)});
            const body=await response.json();
            if (!response.ok) throw Error(Object.values(body.errors || {}).flat()[0] || body.message || 'Jadwal belum dapat ditampilkan. Periksa isian.');
            for (const row of body.data.slice(0,6)) {
                const line=document.createElement('div');line.className='rec-preview-line';
                const date=document.createElement('span');date.textContent=day(row.due_date);
                const amount=document.createElement('strong');amount.textContent=money(row.amount_snapshot);
                line.append(date,amount);result.append(line);
            }
            if (!body.data.length) result.textContent='Tidak ada jadwal dalam rentang tanggal ini.';
        } catch (error) {
            const message=document.createElement('p');message.className='rec-preview-placeholder';message.textContent=error.message;result.append(message);
        } finally {button.disabled=false;button.textContent='Perbarui preview';}
    });
})();
