@props(['status'])
@php
    [$label, $tone] = match($status) {
        'upcoming' => ['Mendatang', 'neutral'],
        'due' => ['Jatuh tempo hari ini', 'warning'],
        'overdue' => ['Terlambat', 'danger'],
        'recorded' => ['Sudah dicatat', 'success'],
        'paused' => ['Dijeda', 'neutral'],
        'active' => ['Aktif', 'success'],
        'inactive' => ['Nonaktif', 'neutral'],
        'archived' => ['Arsip', 'neutral'],
        'pending' => ['Pending · belum terverifikasi', 'warning'],
        'paid' => ['Lunas · pembayaran terverifikasi', 'success'],
        'failed' => ['Gagal', 'danger'],
        'cancelled' => ['Dibatalkan', 'neutral'],
        'expired' => ['Kedaluwarsa', 'neutral'],
        'needs_review' => ['Perlu ditinjau', 'warning'],
        default => ['Belum tersedia', 'neutral'],
    };
@endphp
<span class="status-badge status-{{ $tone }}">{{ $label }}</span>
