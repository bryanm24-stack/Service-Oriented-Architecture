(() => {
    'use strict';
    if (!window.Chart) return;
    const whole = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });
    const fraction = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const money = value => 'Rp' + (Number.isInteger(value) ? whole : fraction).format(value);
    const options = {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        plugins: {
            legend: { display: false },
            tooltip: {
                displayColors: false,
                callbacks: {
                    label: item => (item.dataset.label || item.label) + ' · ' + money(item.raw),
                },
            },
        },
    };
    const trendCanvas = document.querySelector('[data-trend]');
    if (trendCanvas) {
        const rows = JSON.parse(trendCanvas.dataset.trend);
        // Each label is a date with a recorded transaction in the requested period.
        new Chart(trendCanvas, {
            type: 'bar',
            data: {
                labels: rows.map(row => row.date.slice(-2)),
                datasets: [
                    { label: 'Pemasukan', backgroundColor: '#0f766e', data: rows.map(row => Number(row.income)) },
                    { label: 'Pengeluaran', backgroundColor: '#c45132', data: rows.map(row => Number(row.expense)) },
                ],
            },
            options: {
                ...options,
                interaction: { mode: 'index', intersect: false },
                datasets: { bar: { borderRadius: 4, maxBarThickness: 30 } },
                scales: {
                    x: { grid: { display: false }, ticks: { maxRotation: 0 } },
                    y: { beginAtZero: true, grid: { color: '#e4eee9' }, ticks: { maxTicksLimit: 6, callback: money } },
                },
            },
        });
    }
    const categoriesCanvas = document.querySelector('[data-categories]');
    if (!categoriesCanvas) return;
    const items = JSON.parse(categoriesCanvas.dataset.categories);
    const palette = ['#0f766e', '#e6ab41', '#5366aa', '#c45132', '#78b5a2', '#885779'];
    const colors = items.map((_, i) => palette[i] || 'hsl(' + (i * 137.5 % 360) + ', 51%, 45%)');
    document.querySelectorAll('.category-legend li span').forEach((label, i) => {
        label.style.setProperty('--swatch', colors[i]);
    });
    new Chart(categoriesCanvas, {
        type: 'doughnut',
        data: {
            labels: items.map(item => item.name),
            datasets: [{ data: items.map(item => Number(item.amount)), backgroundColor: colors, borderWidth: 2 }],
        },
        options: { ...options, cutout: '64%' },
    });
})();
