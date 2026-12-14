@extends('layouts.app')
@section('title', 'Paket token')
@section('content')
<div class="page-heading">
    <div><p class="eyebrow">Sesuai kebutuhanmu</p><h1>Paket token AI</h1>
        <p class="subtitle">Beli token sekali atau aktifkan kuota bulanan dengan perpanjangan otomatis.</p></div>
    <a class="button secondary" href="{{ route('tokens.wallet') }}">Lihat saldo token</a>
    <a class="button secondary" href="{{ route('token-purchases.index') }}">Riwayat order <x-icon name="arrow" /></a>
</div>
<x-payment-mode :environment="$paymentEnvironment" />
@if($subscription)
<section class="panel wallet-section">
    <div class="section-heading">
        <div><p class="eyebrow">Subscription AI</p><h2>{{ $subscription['name'] }}</h2>
            <p class="muted small">{{ number_format($subscription['monthly_tokens'], 0, ',', '.') }} token/bulan · {{ \App\Support\Money::rupiah(\App\Support\Money::cents($subscription['price_idr'])) }}/bulan</p>
        </div>
        <x-status-badge :status="$subscription['status']" />
    </div>
    @if($subscription['period_ends_at'])
        <p class="muted small">Periode berakhir {{ \Illuminate\Support\Carbon::parse($subscription['period_ends_at'])->timezone('Asia/Jakarta')->format('d M Y H:i') }} WIB. Sisa kuota subscription hangus pada akhir periode.</p>
    @endif
    @if(in_array($subscription['status'], ['active', 'past_due'], true))
        <form method="post" action="{{ route('ai-subscription.cancel') }}" data-confirm
              data-confirm-title="Hentikan perpanjangan?"
              data-confirm-description="Sisa kuota tetap berlaku sampai akhir periode yang telah dibayar."
              data-confirm-label="Hentikan perpanjangan">
            @csrf
            <button type="submit" class="button secondary">Batalkan perpanjangan otomatis</button>
        </form>
    @elseif($subscription['status'] === 'awaiting_payment')
        <p class="muted small">Checkout awal masih menunggu pembayaran. Perpanjangan belum aktif.</p>
        @if(!empty($subscription['first_order_id']))
            <a class="button secondary" href="{{ route('token-purchases.show', $subscription['first_order_id']) }}">Lihat order awal</a>
        @endif
        @if(!empty($subscription['can_discard']))
            <form method="post" action="{{ route('ai-subscription.cancel') }}" data-confirm
                  data-confirm-title="Batalkan order awal?"
                  data-confirm-description="Setelah dibatalkan, Anda dapat memilih paket lain."
                  data-confirm-label="Batalkan order">
                @csrf
                <input type="hidden" name="pending_order_id" value="{{ $subscription['first_order_id'] }}">
                <button type="submit" class="button secondary">Batalkan order awal</button>
            </form>
        @endif
    @elseif($subscription['status'] === 'provisioning')
        <p class="muted small">Pembayaran awal diterima; sistem sedang menyiapkan perpanjangan otomatis.</p>
    @elseif($subscription['status'] === 'needs_review')
        <p class="muted small">Perpanjangan otomatis perlu diperiksa oleh admin. Cek saldo untuk melihat sisa kuota.</p>
    @endif
</section>
@endif
<div class="bundle-grid">
@forelse($bundles as $bundle)
<article class="panel bundle-card" id="paket-{{ $bundle['id'] }}">
    <div class="section-heading"><span class="stat-icon"><x-icon name="sparkle" /></span><x-status-badge :status="$bundle['is_active'] ? 'active' : 'inactive'" /></div>
    <h2>{{ $bundle['name'] }}</h2>
    <p class="bundle-quota">{{ number_format($bundle['token_quota'], 0, ',', '.') }} <span>token</span></p>
    <p class="bundle-price">{{ \App\Support\Money::rupiah(\App\Support\Money::cents($bundle['price_idr'])) }} <span>IDR · sekali beli</span></p>
    <p class="muted small">Kuota diberikan setelah status pembayaran diverifikasi server.</p>
    <form method="post" action="{{ route('token-purchases.store') }}">
        @csrf
        <input type="hidden" name="token_bundle_id" value="{{ $bundle['id'] }}">
        <input type="hidden" name="idempotency_key" value="{{ $keys[$bundle['id']] }}">
        <button type="submit" class="button full">Beli paket <x-icon name="arrow" /></button>
    </form>
    @if(!$subscription || ($subscription['can_subscribe'] ?? false))
        <div class="section-divider"></div>
        <p class="small-label">Atau berlangganan</p>
        <p class="muted small">{{ number_format($bundle['token_quota'], 0, ',', '.') }} token baru setiap bulan. Kuota subscription yang tersisa hangus saat periode berakhir.</p>
        <p class="muted small">Perpanjangan otomatis memerlukan kartu kredit dan fitur recurring aktif pada akun Midtrans merchant.</p>
        @if(\App\Support\Money::cents($bundle['price_idr']) % 100 === 0)
        <form method="post" action="{{ route('ai-subscription.store') }}">
            @csrf
            <input type="hidden" name="token_bundle_id" value="{{ $bundle['id'] }}">
            <input type="hidden" name="idempotency_key" value="{{ $subscriptionKeys[$bundle['id']] }}">
            <button type="submit" class="button secondary full">Langganan {{ \App\Support\Money::rupiah(\App\Support\Money::cents($bundle['price_idr'])) }}/bulan</button>
        </form>
        @else
        <p class="muted small">Subscription memerlukan harga Rupiah bulat tanpa sen.</p>
        @endif
    @endif
</article>
@empty
<section class="panel wide"><x-empty-state title="Paket belum tersedia" description="Belum ada paket aktif. Silakan kembali setelah katalog tersedia." /></section>
@endforelse
</div>
@include('partials.catalog-pagination', ['paginator' => $bundles, 'label' => 'paket'])
@endsection
