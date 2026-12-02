@extends('layouts.app')
@section('title', 'Rekening & target')
@section('content')
<div class="page-heading"><div><p class="eyebrow">Keuangan</p><h1>Rekening &amp; target</h1>
    <p class="subtitle">Catat uang yang Anda miliki dan rencanakan berapa yang perlu disisihkan.</p></div></div>
<section class="panel wish-detail-panel">
    <div class="section-heading"><div><p class="eyebrow">Rekening manual</p>
        <h2>{{ $account['name'] ?? 'Atur rekening pertama Anda' }}</h2></div><x-icon name="wallet" /></div>
    @if($account)
        <p>Saldo tercatat <strong>{{ \App\Support\Money::displayDecimal($account['current_balance']) }}</strong></p>
        <p class="muted small">Saldo awal {{ \App\Support\Money::displayDecimal($account['opening_balance']) }} + seluruh pemasukan − seluruh pengeluaran.</p>
    @endif
    <details @if(!$account || $errors->any()) open @endif><summary>{{ $account ? 'Ubah saldo awal atau nama' : 'Isi saldo awal' }}</summary>
        <p class="muted small">Masukkan saldo sebelum transaksi pertama yang Anda catat. Semua transaksi akun ini masuk dalam satu rekening manual.</p>
        <form method="post" action="{{ route('planning.account') }}" class="form-panel">
            @csrf @method('PUT')
            <x-form-field name="name" label="Nama rekening" maxlength="80" :value="$account['name'] ?? 'Rekening saya'" :required="true" />
            <x-form-field name="opening_balance" label="Saldo awal (Rp)" inputmode="decimal" placeholder="1000000" :value="$account['opening_balance'] ?? ''" :required="true" />
            <button class="button" type="submit">Simpan saldo awal</button>
        </form>
    </details>
</section>
<div class="section-heading"><div><h2>Target tabungan</h2><p class="muted small">Dana terkumpul diisi manual. Mencatat target tidak memindahkan uang atau menambah saldo.</p></div>
    <a class="button secondary" href="{{ route('planning.create') }}">Tambah target</a></div>
<div class="category-grid">
@forelse($goals as $goal)
    <article class="panel">
        <span class="tag">{{ ['active'=>'Berjalan','reached'=>'Tercapai','overdue'=>'Lewat tenggat'][$goal['status']] }}</span>
        <h3>{{ $goal['name'] }}</h3>
        <p>{{ \App\Support\Money::displayDecimal($goal['amount_saved']) }} dari {{ \App\Support\Money::displayDecimal($goal['amount_target']) }}</p>
        @if($goal['status'] === 'active')
            <p><strong>{{ \App\Support\Money::displayDecimal($goal['monthly_required']) }} / bulan</strong><br><small>{{ $goal['months_remaining'] }} bulan termasuk bulan ini, sampai {{ $goal['target_month'] }}.</small></p>
        @elseif($goal['status'] === 'overdue')
            <p>Sisa {{ \App\Support\Money::displayDecimal($goal['remaining']) }}. Perbarui tenggat untuk menghitung rencana baru.</p>
        @else
            <p>Dana sudah cukup untuk target ini.</p>
        @endif
        <a class="text-link" href="{{ route('planning.edit', $goal['id']) }}">Ubah target / dana terkumpul</a>
    </article>
@empty
    <p class="panel">Belum ada target. Tambahkan tujuan seperti uang muka rumah atau dana darurat.</p>
@endforelse
</div>
@endsection
