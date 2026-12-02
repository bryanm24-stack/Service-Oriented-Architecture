@props(['purchase'])
@if (($purchase['status'] ?? '') === 'pending')
<section class="catalog-notice" data-payment-watch data-url="{{ route('token-purchases.status', $purchase['order_id']) }}" data-token="{{ csrf_token() }}" data-order="{{ $purchase['order_id'] }}" data-status="{{ $purchase['status'] }}">
    <x-icon name="shield" /><div><strong>Pemeriksaan pembayaran otomatis</strong>
    <p data-payment-watch-message role="status" aria-live="polite">Menunggu konfirmasi Midtrans. Halaman akan diperbarui setelah pembayaran terverifikasi.</p></div>
</section>
@endif
