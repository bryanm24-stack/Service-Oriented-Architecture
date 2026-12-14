@extends('layouts.app')
@section('title', 'Wish & cicilan')
@section('content')
<div class="page-heading">
    <div>
        <p class="eyebrow">Rencana pembelian</p>
        <h1>Wish & cicilan</h1>
        <p class="subtitle">Pantau tabungan tunai dan cicilan dalam satu daftar.</p>
    </div>
    <a class="button" href="{{ route('wishes.create') }}"><x-icon name="plus" />Tambah rencana</a>
</div>
<div class="wish-overview" aria-label="Ringkasan rencana">
    <span><strong>{{ $wishes->count() }}</strong> rencana</span>
    <span><strong>{{ $wishes->where('status', 'planned')->count() }}</strong> aktif</span>
    <span><strong>{{ $wishes->where('status', 'paid')->count() }}</strong> lunas</span>
</div>
<div class="wish-grid">
@forelse ($wishes as $wish)
    @php
        $schedules = collect($wish['installment_schedules'] ?? []);
        $payments = collect($wish['payments'] ?? []);
        $paidCount = $schedules->where('status', 'paid')->count();
        $paid = $wish['status'] === 'paid';
        $started = $payments->isNotEmpty() || $paidCount > 0;
        $totalCents = \App\Support\Money::cents((string) $wish['price']) + \App\Support\Money::cents((string) ($wish['interest_total'] ?? '0'));
        $paidCents = $payments->sum(fn ($payment) => \App\Support\Money::cents((string) $payment['amount']));
        $cash = $wish['payment_method'] === 'cash';
        $savedCents = \App\Support\Money::cents((string) ($wish['saved_amount'] ?? '0'));
        $progressCents = $cash && !$paid ? $savedCents : $paidCents;
        $remainingCents = $paid ? 0 : max(0, $totalCents - $progressCents);
        $started = $started || $savedCents > 0;
    @endphp
    <a class="panel wish-card" href="{{ route('wishes.show', $wish['id_wish']) }}">
        <div class="wish-card-top">
            <span class="stat-icon"><x-icon name="wallet" /></span>
            <span class="transaction-type {{ $paid ? 'income-tag' : 'expense-tag' }}">{{ $paid ? ($cash ? 'Sudah dibeli' : 'Lunas') : ($cash && ($wish['savings_ready'] ?? false) ? 'Siap dibeli' : ($started ? ($cash ? 'Menabung' : 'Berjalan') : 'Direncanakan')) }}</span>
        </div>
        <h2>{{ $wish['name'] }}</h2>
        <p class="wish-card-price">{{ \App\Support\Money::rupiah(\App\Support\Money::cents((string) $wish['price'])) }}</p>
        <dl class="wish-card-facts">
            <div><dt>Pembayaran</dt><dd>{{ $wish['payment_method'] === 'installment' ? 'Cicilan' : 'Tunai' }}</dd></div>
            @if ($wish['payment_method'] === 'installment')
                <div><dt>Tenor</dt><dd>{{ $wish['tenor_months'] }} bulan</dd></div>
                <div><dt>Angsuran pertama</dt><dd>{{ \App\Support\Money::rupiah(\App\Support\Money::cents((string) $wish['installment_amount'])) }}</dd></div>
            @endif
            <div><dt>{{ $cash ? 'Kurang dari target' : 'Sisa pembayaran' }}</dt><dd>{{ \App\Support\Money::rupiah($remainingCents) }}</dd></div>
        </dl>
        @if (!$paid || !$cash)
            <div class="wish-progress">
                <span>{{ $cash ? 'Terkumpul '.\App\Support\Money::rupiah($savedCents) : $paidCount.' dari '.$schedules->count().' cicilan tercatat' }}</span>
                <progress max="{{ max(1, $totalCents) }}" value="{{ min($totalCents, $progressCents) }}" aria-label="Progres pembayaran {{ $wish['name'] }}">{{ $paidCount }}/{{ $schedules->count() }}</progress>
            </div>
        @endif
        <span class="wish-card-footer">Lihat detail <x-icon name="arrow" /></span>
    </a>
@empty
    <section class="panel wide">
        <x-empty-state title="Belum ada rencana pembelian" description="Tambahkan barang yang ingin dibeli secara tunai atau cicilan." />
        <a class="button empty-action" href="{{ route('wishes.create') }}"><x-icon name="plus" />Buat rencana pertama</a>
    </section>
@endforelse
</div>
@endsection
