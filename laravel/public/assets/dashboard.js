(() => {
    'use strict';
    if (!window.Chart) return;
    const whole = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });
    const fraction = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const money = value => 'Rp' + (Number.isInteger(value) ? whole : fraction).format(value);
    const exactMoney=value=>{
        const text=String(value),match=/^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(text);
        if(!match)return money(Number(value));
        const decimal=(match[3]||'').padEnd(2,'0');
        return (match[1]||'')+'Rp'+match[2].replace(/\B(?=(\d{3})+(?!\d))/g,'.')+(decimal==='00'?'':','+decimal);
    };
    const options = {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        plugins: {
            legend: { display: false },
            tooltip: {
                displayColors: false,
                callbacks: {
                    label: item => (item.dataset.label || item.label) + ' · ' + exactMoney(item.dataset.exactValues?.[item.dataIndex] ?? item.raw),
                },
            },
        },
    };
    window.addEventListener('soa:theme',syncTheme);
    const trendCanvas = document.querySelector('[data-trend]');
    if (trendCanvas) {
        const rows = JSON.parse(trendCanvas.dataset.trend);
        // Each label is a date with a recorded transaction in the requested period.
        new Chart(trendCanvas, {
            type: 'bar',
            data: {
                labels: rows.map(row => row.date.slice(-2)),
                datasets: [
                    { label: 'Pemasukan', backgroundColor: '#0f766e', data: rows.map(row => Number(row.income)), exactValues: rows.map(row=>row.income) },
                    { label: 'Pengeluaran', backgroundColor: '#c45132', data: rows.map(row => Number(row.expense)), exactValues: rows.map(row=>row.expense) },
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
    if (!categoriesCanvas) { syncTheme(); return; }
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
            datasets: [{ data: items.map(item => Number(item.amount)), backgroundColor: colors, borderWidth: 2, exactValues: items.map(item=>item.amount) }],
        },
        options: { ...options, cutout: '64%' },
    });
    syncTheme();
    function syncTheme(){
        const style=getComputedStyle(document.documentElement),ink=style.getPropertyValue('--muted').trim(),grid=style.getPropertyValue('--chart-grid').trim();
        Object.values(Chart.instances).forEach(chart=>{
            chart.options.color=ink;
            Object.values(chart.options.scales||{}).forEach(scale=>{if(scale.ticks)scale.ticks.color=ink;if(scale.grid)scale.grid.color=grid;});
            if(chart.config.type==='doughnut')chart.data.datasets.forEach(d=>d.borderColor=style.getPropertyValue('--surface').trim());
            chart.update('none');
        });
    }
})();
