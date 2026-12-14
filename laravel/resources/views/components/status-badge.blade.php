@props(['status'])
@php
    [$label, $tone] = match($status) {
        'planned' => ['Rencana · belum dicatat', 'neutral'],
        'wish_paid' => ['Lunas · sudah dicatat', 'success'],
        'running' => ['Berjalan', 'warning'],
        'review' => ['Perlu ditinjau', 'warning'],
        'processing' => ['Menunggu pencatatan', 'warning'],
        'completed' => ['Selesai', 'neutral'],
        'upcoming' => ['Mendatang', 'neutral'],
        'due' => ['Jatuh tempo hari ini', 'warning'],
        'overdue' => ['Terlambat', 'danger'],
        'recorded' => ['Sudah dicatat', 'success'],
        'paused' => ['Dijeda', 'neutral'],
        'banned' => ['Diblokir', 'danger'],
        'active' => ['Aktif', 'success'],
        'inactive' => ['Nonaktif', 'neutral'],
        'archived' => ['Arsip', 'neutral'],
        'pending' => ['Pending · belum terverifikasi', 'warning'],
        'awaiting_payment' => ['Menunggu pembayaran', 'warning'],
        'provisioning' => ['Menyiapkan perpanjangan', 'warning'],
        'past_due' => ['Periode berakhir · cek tagihan', 'danger'],
        'paid' => ['Lunas · pembayaran terverifikasi', 'success'],
        'failed' => ['Gagal', 'danger'],
        'cancelled' => ['Dibatalkan', 'neutral'],
        'expired' => ['Kedaluwarsa', 'neutral'],
        'needs_review' => ['Perlu ditinjau', 'warning'],
        default => ['Belum tersedia', 'neutral'],
    };
@endphp
<span class="status-badge status-{{ $tone }}">{{ $label }}</span>
