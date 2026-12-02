(() => {
    'use strict';
    const watch = document.querySelector('[data-payment-watch]');
    const history = document.querySelector('[data-payment-history]');
    if (!watch && !history) return;
    let timer, running = false, stopped = false;
    const message = watch?.querySelector('[data-payment-watch-message]');
    const known = new Map([...document.querySelectorAll('[data-order-status]')].map(row => [row.dataset.order, row.dataset.orderStatus]));
    const schedule = delay => { clearTimeout(timer); if (!stopped) timer = setTimeout(check, delay); };
    const check = async () => {
        if (stopped || running || document.hidden || !navigator.onLine) return;
        running = true;
        let delay = 5000;
        try {
            const response = await fetch(watch?.dataset.url || history.dataset.url, {
                method: watch ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store',
                headers: { Accept: 'application/json', ...(watch ? { 'X-CSRF-TOKEN': watch.dataset.token } : {}) },
                signal: AbortSignal.timeout(15000),
            });
            if (response.redirected || response.status === 401 || response.status === 419) { stopped = true; location.reload(); return; }
            if (!response.ok) { delay = response.status === 429 ? 30000 : 15000; throw new Error(); }
            const body = await response.json();
            if (watch) {
                if (body.data?.order_id !== watch.dataset.order) throw new Error();
                if (body.data.status !== watch.dataset.status) { stopped = true; location.reload(); return; }
                if (message) message.textContent = 'Belum ada pembayaran terverifikasi. Pemeriksaan berjalan otomatis.';
            } else {
                if (!Array.isArray(body.data)) throw new Error();
                const changed = body.data.length !== known.size || body.data.some(row => known.get(row.order_id) !== row.status);
                if (changed) { stopped = true; location.reload(); return; }
            }
        } catch {
            if (message) message.textContent = 'Status belum dapat diverifikasi. Sistem akan mencoba lagi; saldo belum dinyatakan bertambah.';
            delay = Math.max(delay, 15000);
        } finally { running = false; schedule(delay); }
    };
    document.addEventListener('visibilitychange', () => { clearTimeout(timer); if (!document.hidden) schedule(0); });
    addEventListener('online', () => schedule(0));
    addEventListener('pagehide', () => { stopped = true; clearTimeout(timer); });
    addEventListener('pageshow', event => {
        if (event.persisted) { stopped = false; schedule(0); }
    });
    schedule(0);
})();
