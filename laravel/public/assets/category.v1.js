(() => {
    'use strict';
    const dialog = document.getElementById('category-quick-dialog');
    if (!dialog) return;
    document.querySelectorAll('[data-open-category-dialog]').forEach(button => button.addEventListener('click', () => {
        dialog.querySelector('[role="alert"]').hidden = true;
        dialog.showModal();
        dialog.querySelector('input[name="name"]').focus();
    }));
    document.addEventListener('submit', async event => {
        const form = event.target;
        if (!(form instanceof HTMLFormElement) || !form.hasAttribute('data-category-quick-form') || event.defaultPrevented) return;
        event.preventDefault();
        const error = dialog.querySelector('[role="alert"]');
        error.hidden = true;
        try {
            const response = await fetch(form.action, { method: 'POST', credentials: 'same-origin', headers: { Accept: 'application/json', 'X-CSRF-TOKEN': form.querySelector('[name="_token"]').value }, body: new FormData(form) });
            if (response.redirected) throw new Error('Sesi berakhir. Muat ulang halaman lalu masuk kembali.');
            const body = await response.json();
            if (!response.ok) throw new Error(Object.values(body.errors || {}).flat()[0] || body.message || 'Kategori belum dapat disimpan.');
            const category = body.data;
            const select = document.getElementById(form.dataset.target);
            if (!category?.id || !select) throw new Error('Kategori tersimpan. Muat ulang pilihan kategori untuk menggunakannya.');
            let option = [...select.options].find(item => item.value === String(category.id));
            if (!option) { option = new Option(category.name + ' · Pribadi', category.id); select.add(option); }
            select.value = String(category.id);
            select.dispatchEvent(new Event('change', { bubbles: true }));
            form.reset();
            dialog.close();
        } catch (problem) {
            error.textContent = problem.message || 'Koneksi terputus. Periksa kategori sebelum mencoba kembali.';
            error.hidden = false;
        } finally {
            delete form.dataset.submitting;
            form.querySelectorAll('button[data-submitting]').forEach(button => {
                button.disabled = false;
                if (button.dataset.originalHtml !== undefined) button.innerHTML = button.dataset.originalHtml;
                button.removeAttribute('aria-busy');
                delete button.dataset.submitting;
                delete button.dataset.originalHtml;
            });
        }
    });
})();
