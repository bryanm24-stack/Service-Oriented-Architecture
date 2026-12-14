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
    $cash = $wish['payment_method'] === 'cash';
    $savings = collect($wish['savings'] ?? []);
    $savedCents = \App\Support\Money::cents((string) ($wish['saved_amount'] ?? '0'));
    $interestLabels = ['flat'=>'Flat','effective'=>'Efektif (angsuran menurun)','annuity'=>'Anuitas','manual'=>'Sesuai tagihan'];
    $interestMethod = $wish['interest_method'] ?? 'flat';
    $hasPayments = $payments->isNotEmpty() || $paidCount > 0;
@endphp
<div class="page-heading">
    <div>
        <a class="back-link" href="{{ route('wishes.index') }}"><x-icon name="left" />Semua rencana</a>
        <p class="eyebrow">Detail rencana pembelian</p>
        <h1>{{ $wish['name'] }}</h1>
        <p class="subtitle">{{ $wish['payment_method'] === 'installment' ? 'Cicilan '.$wish['tenor_months'].' bulan' : 'Pembelian tunai' }} · Dibuat {{ \Carbon\CarbonImmutable::parse($wish['createdAt'])->timezone('Asia/Jakarta')->locale('id')->translatedFormat('d M Y') }}</p>
    </div>
    @if($cash)<span class="wish-state">{{ $paid ? 'Sudah dibeli' : (($wish['savings_ready'] ?? false) ? 'Siap dibeli' : 'Menabung') }}</span>@else<x-status-badge :status="$paid ? 'wish_paid' : ($hasPayments ? 'running' : 'planned')" />@endif
</div>
<div class="cash-flow-grid">
    <section class="panel metric"><p class="muted small">{{ $cash ? 'Target pembelian' : 'Total rencana termasuk bunga' }}</p><strong>{{ \App\Support\Money::rupiah($totalCents) }}</strong></section>
    <section class="panel metric"><p class="muted small">{{ $cash && !$paid ? 'Tabungan terkumpul' : 'Sudah dicatat dibayar' }}</p><strong class="income-value">{{ \App\Support\Money::rupiah($cash && !$paid ? $savedCents : $paidCents) }}</strong></section>
    <section class="panel metric"><p class="muted small">{{ $cash ? 'Kurang dari target' : 'Sisa pembayaran' }}</p><strong class="expense-value">{{ \App\Support\Money::rupiah($cash && !$paid ? max(0,$priceCents-$savedCents) : $remainingCents) }}</strong></section>
</div>
<section class="panel wish-detail-panel">
    <h2>Rincian barang</h2>
    <dl class="wish-detail-facts">
        <div><dt>Harga barang</dt><dd>{{ \App\Support\Money::rupiah($priceCents) }}</dd></div>
        @if ($wish['payment_method'] === 'installment')
            <div><dt>Uang muka</dt><dd>{{ \App\Support\Money::rupiah($downCents) }}</dd></div>
            <div><dt>Metode bunga</dt><dd>{{ $interestLabels[$interestMethod] }}</dd></div><div><dt>Suku bunga per tahun</dt><dd>{{ $interestMethod==='manual' ? 'Sesuai nominal tagihan' : number_format((float) ($wish['interest_rate'] ?? 0), 2, ',', '.').'%' }}</dd></div>
            <div><dt>Total bunga</dt><dd>{{ \App\Support\Money::rupiah($interestCents) }}</dd></div>
            <div><dt>Tenor</dt><dd>{{ $wish['tenor_months'] }} bulan</dd></div>
            <div><dt>Cicilan tercatat</dt><dd>{{ $paidCount }} dari {{ $schedules->count() }}</dd></div>
        @endif
    </dl>
    @if (! $paid && ! $hasPayments)
        <div class="row-actions">
            <a class="button secondary compact-button" href="{{ route('wishes.edit', $wish['id_wish']) }}"><x-icon name="edit" />Edit rencana</a>
            <form method="post" action="{{ route('wishes.destroy', $wish['id_wish']) }}" data-confirm data-confirm-title="Arsipkan rencana?" data-confirm-description="Rencana ini akan disembunyikan dari daftar aktif. Riwayatnya tetap disimpan." data-confirm-label="Ya, arsipkan">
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
                <div><strong>{{ \App\Support\Money::rupiah(\App\Support\Money::cents((string) $schedule['amount_snapshot'])) }}</strong>
                @if(isset($schedule['principal_snapshot']))<p class="muted small">Pokok {{ \App\Support\Money::displayDecimal($schedule['principal_snapshot']) }} · Bunga {{ \App\Support\Money::displayDecimal($schedule['interest_snapshot']) }}</p>@endif</div>
                @if ($schedule['status'] === 'paid')
                    <div><x-status-badge status="recorded" /><p class="muted small">Transaksi #{{ $schedule['transaction_id'] }}</p></div>
                @else
                    <form method="post" action="{{ route('wishes.installments.pay', [$wish['id_wish'], $schedule['id_installment']]) }}" data-mutation>
                        @csrf<input type="hidden" name="idempotency_key" value="{{ (string) \Illuminate\Support\Str::uuid() }}">
                        <x-status-badge :status="$schedule['due_date'] < now('Asia/Jakarta')->toDateString() ? 'overdue' : ($schedule['due_date'] === now('Asia/Jakarta')->toDateString() ? 'due' : 'planned')" />
                        <button class="button secondary compact-button" type="submit">Catat sudah dibayar</button>
                    </form>
                @endif
                @if($interestMethod==='manual' && $schedule['status']!=='paid')
                <details class="wish-adjust"><summary>Ubah tagihan periode ini</summary><form method="post" action="{{ route('wishes.installments.update',[$wish['id_wish'],$schedule['id_installment']]) }}" data-mutation>@csrf @method('PATCH')<div class="field"><label for="interest-{{ $schedule['id_installment'] }}">Bunga tagihan (Rp)</label><input id="interest-{{ $schedule['id_installment'] }}" name="interest" inputmode="decimal" value="{{ $schedule['interest_snapshot'] ?? '0.00' }}" required></div><div class="field"><label for="due-{{ $schedule['id_installment'] }}">Jatuh tempo</label><input id="due-{{ $schedule['id_installment'] }}" name="due_date" type="date" value="{{ $schedule['due_date'] }}" required></div><button class="button secondary compact-button">Simpan tagihan</button></form></details>
                @endif
            </article>
        @empty
            <x-empty-state title="Jadwal belum tersedia" description="Periksa tenor rencana pembelian ini." />
        @endforelse
        @if ($paid)<p class="wish-complete"><x-icon name="check" />Seluruh pembayaran telah dicatat. Rencana ini lunas.</p>@endif
    </section>
@else
    @include('wishes.savings')
@endif
@if($payments->isNotEmpty())
<section class="panel wish-detail-panel"><div class="section-heading"><h2>Riwayat pembayaran</h2><span class="muted small">Pengeluaran aktual</span></div>
@foreach($payments as $payment)<div class="wish-history-row"><div><strong>{{ ['cash'=>'Pembelian tunai','down_payment'=>'Uang muka','installment'=>'Pembayaran cicilan'][$payment['payment_type']] }}</strong>@if(isset($payment['transaction_id']))<p class="small muted">Transaksi #{{ $payment['transaction_id'] }}</p>@endif</div><strong>{{ \App\Support\Money::displayDecimal($payment['amount']) }}</strong></div>@endforeach
</section>
@endif
@endsection
