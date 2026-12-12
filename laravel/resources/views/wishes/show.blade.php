@extends('layouts.app')
@section('title', $wish['name'])
@section('content')
@php
    $schedules = collect($wish['installment_schedules'] ?? []);
    $payments = collect($wish['payments'] ?? []);
    $paidCount = $schedules->where('status', 'paid')->count();
    $paid = $wish['status'] === 'paid';
    $priceCents = \App\Support\Money::cents((string) $wish['price']);
    $interestCents = \App\Support\Money::cents((string) ($wish['interest_total'] ?? '0'));
    $totalCents = $priceCents + $interestCents;
    $paidCents = $payments->sum(fn ($payment) => \App\Support\Money::cents((string) $payment['amount']));
    $remainingCents = $paid ? 0 : max(0, $totalCents - $paidCents);
    $downCents = \App\Support\Money::cents((string) ($wish['down_payment'] ?? '0'));
    $downPaymentRecorded = $payments->contains('payment_type', 'down_payment');
    $hasPayments = $payments->isNotEmpty() || $paidCount > 0;
@endphp
<div class="page-heading">
    <div>
        <a class="back-link" href="{{ route('wishes.index') }}"><x-icon name="left" />Semua rencana</a>
        <p class="eyebrow">Detail rencana pembelian</p>
        <h1>{{ $wish['name'] }}</h1>
        <p class="subtitle">{{ $wish['payment_method'] === 'installment' ? 'Cicilan '.$wish['tenor_months'].' bulan' : 'Pembelian tunai' }} · Dibuat {{ \Carbon\CarbonImmutable::parse($wish['createdAt'])->timezone('Asia/Jakarta')->locale('id')->translatedFormat('d M Y') }}</p>
    </div>
    <x-status-badge :status="$paid ? 'wish_paid' : ($hasPayments ? 'running' : 'planned')" />
</div>
<div class="cash-flow-grid">
    <section class="panel metric"><p class="muted small">Total rencana termasuk bunga</p><strong>{{ \App\Support\Money::rupiah($totalCents) }}</strong></section>
    <section class="panel metric"><p class="muted small">Sudah dicatat dibayar</p><strong class="income-value">{{ \App\Support\Money::rupiah($paidCents) }}</strong></section>
    <section class="panel metric"><p class="muted small">Sisa pembayaran</p><strong class="expense-value">{{ \App\Support\Money::rupiah($remainingCents) }}</strong></section>
</div>
<section class="panel wish-detail-panel">
    <h2>Rincian barang</h2>
    <dl class="wish-detail-facts">
        <div><dt>Harga barang</dt><dd>{{ \App\Support\Money::rupiah($priceCents) }}</dd></div>
        @if ($wish['payment_method'] === 'installment')
            <div><dt>Uang muka</dt><dd>{{ \App\Support\Money::rupiah($downCents) }}</dd></div>
            <div><dt>Bunga flat per tahun</dt><dd>{{ number_format((float) ($wish['interest_rate'] ?? 0), 2, ',', '.') }}%</dd></div>
            <div><dt>Total bunga</dt><dd>{{ \App\Support\Money::rupiah($interestCents) }}</dd></div>
            <div><dt>Tenor</dt><dd>{{ $wish['tenor_months'] }} bulan</dd></div>
            <div><dt>Cicilan tercatat</dt><dd>{{ $paidCount }} dari {{ $schedules->count() }}</dd></div>
        @endif
    </dl>
    @if (! $paid && ! $hasPayments)
        <div class="row-actions">
            <a class="button secondary compact-button" href="{{ route('wishes.edit', $wish['id_wish']) }}"><x-icon name="edit" />Edit rencana</a>
            <form method="post" action="{{ route('wishes.destroy', $wish['id_wish']) }}" data-confirm>
                @csrf @method('DELETE')<button class="button secondary compact-button" type="submit"><x-icon name="trash" />Arsipkan rencana</button>
            </form>
        </div>
    @endif
</section>
@if ($wish['payment_method'] === 'installment')
    <section class="panel wish-detail-panel">
        <div class="section-heading"><div><h2>Jadwal pembayaran</h2><p class="muted small">Catat hanya pembayaran yang sudah dilakukan. Setiap pembayaran menjadi pengeluaran.</p></div></div>
        @if ($downCents > 0)
            <article class="installment-row">
                <div><h3>Uang muka</h3><p class="muted small">{{ $downPaymentRecorded ? 'Sudah dicatat sebagai pengeluaran' : 'Catat DP agar rencana dapat dinyatakan lunas' }}</p></div>
                <strong>{{ \App\Support\Money::rupiah($downCents) }}</strong>
                @if ($downPaymentRecorded)
                    <x-status-badge status="recorded" />
                @elseif (! $paid)
                    <form method="post" action="{{ route('wishes.down-payment.pay', $wish['id_wish']) }}" data-mutation>
                        @csrf<input type="hidden" name="idempotency_key" value="{{ (string) \Illuminate\Support\Str::uuid() }}">
                        <button class="button secondary compact-button" type="submit">Catat DP dibayar</button>
                    </form>
                @endif
            </article>
        @endif
        @forelse ($schedules as $schedule)
            <article class="installment-row">
                <div><h3>Cicilan {{ $schedule['period_number'] }}</h3><p class="muted small">Jatuh tempo {{ \Carbon\CarbonImmutable::parse($schedule['due_date'])->locale('id')->translatedFormat('d M Y') }}</p></div>
                <strong>{{ \App\Support\Money::rupiah(\App\Support\Money::cents((string) $schedule['amount_snapshot'])) }}</strong>
                @if ($schedule['status'] === 'paid')
                    <div><x-status-badge status="recorded" /><p class="muted small">Transaksi #{{ $schedule['transaction_id'] }}</p></div>
                @else
                    <form method="post" action="{{ route('wishes.installments.pay', [$wish['id_wish'], $schedule['id_installment']]) }}" data-mutation>
                        @csrf<input type="hidden" name="idempotency_key" value="{{ (string) \Illuminate\Support\Str::uuid() }}">
                        <x-status-badge :status="$schedule['due_date'] < now('Asia/Jakarta')->toDateString() ? 'overdue' : ($schedule['due_date'] === now('Asia/Jakarta')->toDateString() ? 'due' : 'planned')" />
                        <button class="button secondary compact-button" type="submit">Catat sudah dibayar</button>
                    </form>
                @endif
            </article>
        @empty
            <x-empty-state title="Jadwal belum tersedia" description="Periksa tenor rencana pembelian ini." />
        @endforelse
        @if ($paid)<p class="wish-complete"><x-icon name="check" />Seluruh pembayaran telah dicatat. Rencana ini lunas.</p>@endif
    </section>
@else
    <section class="panel wish-detail-panel">
        <h2>Pembayaran tunai</h2>
        @if (! $paid)
            <form method="post" action="{{ route('wishes.pay', $wish['id_wish']) }}" class="wish-cash-form" data-mutation>
                @csrf<input type="hidden" name="idempotency_key" value="{{ (string) \Illuminate\Support\Str::uuid() }}">
                <div class="field"><label for="actual-amount">Harga beli aktual (Rp)</label>
                <input id="actual-amount" name="actual_amount" type="text" inputmode="decimal" min="0.01" step="0.01" max="9999999999999.99" value="{{ old('actual_amount', $wish['price']) }}" required></div>
                <p class="muted small">Pencatatan ini membuat satu pengeluaran. Tidak melakukan transfer uang.</p>
                <button class="button" type="submit"><x-icon name="check" />Catat sudah dibayar</button>
            </form>
        @else
            <p class="wish-complete"><x-icon name="check" />Pembelian lunas · Transaksi #{{ $wish['paid_transaction_id'] }}</p>
        @endif
    </section>
@endif
@endsection
