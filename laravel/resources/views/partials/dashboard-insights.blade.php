@push('head')
    <link rel="stylesheet" href="{{ asset('assets/dashboard.css') }}">
    @if($summary['trend'])
        <script defer src="{{ asset('assets/chart.umd.js') }}"></script>
        <script defer src="{{ asset('assets/dashboard.js') }}"></script>
    @endif
@endpush
<div class="dashboard-plots">
    <section class="panel">
        <h2>Arus kas harian</h2>
        <p class="muted small">{{ $periodLabel }} · {{ count($summary['trend']) }} hari dengan transaksi</p>
        @if($summary['trend'] && ($summary['income'] != 0 || $summary['expense'] != 0))
            <div class="cash-legend small"><span>Pemasukan</span><span>Pengeluaran</span></div>
            <div class="cash-chart">
                <canvas data-trend="{{ json_encode($summary['trend']) }}" role="img"
                    aria-label="Pemasukan dan pengeluaran per hari dalam rupiah"></canvas>
            </div>
            <details class="daily-values">
                <summary class="text-link">Lihat angka harian</summary>
                <div class="table-wrap" tabindex="0" role="region" aria-label="Arus kas harian"><table class="data-table">
                    <thead><tr><th>Tanggal</th><th class="amount">Pemasukan</th><th class="amount">Pengeluaran</th></tr></thead>
                    <tbody>
                    @foreach($summary['trend'] as $day)
                        <tr><td>{{ substr($day['date'], -2) }}</td>
                            <td class="amount">{{ \App\Support\Money::displayDecimal($day['income']) }}</td>
                            <td class="amount">{{ \App\Support\Money::displayDecimal($day['expense']) }}</td></tr>
                    @endforeach
                    </tbody>
                </table></div>
            </details>
        @elseif($summary['trend'])
            <p class="plot-empty">Semua transaksi bernilai Rp0.</p>
        @else
            <p class="plot-empty">Belum ada transaksi pada {{ $periodLabel }}.</p>
        @endif
    </section>
    <section class="panel">
        <h2>Pengeluaran per kategori</h2>
        <p class="muted small">{{ $periodLabel }} · {{ \App\Support\Money::displayDecimal($summary['expense']) }}</p>
        @if($summary['categories'])
            <div class="category-chart">
                <canvas data-categories="{{ json_encode($summary['categories']) }}" role="img"
                    aria-label="Proporsi pengeluaran per kategori"></canvas>
            </div>
            <ul class="financial-list small category-legend">
                @foreach($summary['categories'] as $item)
                    <li><span>{{ $item['name'] }}</span>
                        <strong>{{ \App\Support\Money::displayDecimal($item['amount']) }}</strong></li>
                @endforeach
            </ul>
        @else
            <p class="plot-empty">Belum ada pengeluaran pada {{ $periodLabel }}.</p>
        @endif
    </section>
</div>
<div class="dashboard-facts">
    <section class="panel">
        <h2>Anggaran</h2>
        <p class="muted small">{{ $periodLabel }} · Kategori yang dianggarkan</p>
        @if($summary['budget'])
            @php($budget = $summary['budget'])
            <strong class="fact-number">{{ \App\Support\Money::displayDecimal($budget['remaining']) }}</strong>
            <p class="small">Sisa anggaran · Terpakai {{ \App\Support\Money::displayDecimal($budget['spent']) }}
                dari {{ \App\Support\Money::displayDecimal($budget['allocated']) }}</p>
            <a class="text-link" href="{{ route('budgets.show', $budget['id']) }}">Rincian anggaran</a>
        @else
            <p>Belum ada anggaran bulan ini.</p>
            <a class="text-link" href="{{ route('budgets.index') }}">Lihat anggaran</a>
        @endif
    </section>
    <section class="panel">
        <h2>Token AI</h2>
        <p class="muted small">Saldo saat ini</p>
        <strong class="fact-number">{{ number_format((int) $summary['wallet']['available'], 0, ',', '.') }} token</strong>
        <p class="small">{{ number_format((int) $summary['wallet']['reserved'], 0, ',', '.') }} token ditahan</p>
        <a class="text-link" href="{{ route('tokens.wallet', ['period' => $period]) }}">Lihat pemakaian</a>
    </section>
    <section class="panel">
        <h2>Tagihan terdekat</h2>
        <p class="muted small">{{ $periodLabel }} · Belum dibayar</p>
        <ul class="financial-list small">
            @forelse($summary['bills'] as $bill)
                <li><span>{{ substr($bill['due_date'], -2) }} · {{ $bill['name'] }}</span>
                    <strong>{{ \App\Support\Money::displayDecimal($bill['amount']) }}</strong></li>
            @empty
                <li>Belum ada tagihan terbuka.</li>
            @endforelse
        </ul>
        <a class="text-link" href="{{ route('recurring.index') }}">Lihat tagihan</a>
    </section>
</div>
