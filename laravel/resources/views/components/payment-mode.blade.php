@props(['environment' => 'unconfigured'])
<div class="catalog-notice" data-payment-environment="{{ $environment }}">
    <x-icon name="shield" />
    <div>
        @if ($environment === 'sandbox')
            <strong>Pembayaran sandbox Midtrans</strong>
            <p>Mode demo. Gunakan simulator sandbox; status mengikuti verifikasi server.</p>
        @elseif ($environment === 'production')
            <strong>Pembayaran Midtrans · mode produksi</strong>
            <p>Status pembayaran mengikuti hasil verifikasi server.</p>
        @else
            <strong>Mode pembayaran belum tersedia</strong>
            <p>Periksa koneksi dan konfigurasi backend sebelum melakukan pembayaran.</p>
        @endif
    </div>
</div>
