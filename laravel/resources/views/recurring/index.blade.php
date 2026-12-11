@extends('layouts.app')
@section('title', 'Biaya rutin')
@section('content')
<div class="page-heading">
    <div><h1>Biaya rutin</h1><p class="subtitle">Konfirmasi tagihan yang sudah kamu bayar untuk mencatat pengeluaran.</p></div>
    <a class="button" href="{{ route('recurring.create') }}">Tambah tagihan</a>
</div>
<section class="panel">
    <div class="row-actions">
        <form method="get" action="{{ route('recurring.index') }}">
            <label>Status template <select name="status"><option value="">Semua</option><option value="active" @selected(($filters['status'] ?? '') === 'active')>Aktif</option><option value="paused" @selected(($filters['status'] ?? '') === 'paused')>Dijeda</option></select></label>
            <button class="button secondary" type="submit">Filter</button>
        </form>
        <form method="post" action="{{ route('recurring.run') }}">@csrf<button class="button secondary" type="submit">Perbarui jadwal</button></form>
    </div>
    <p class="field-help">Pembaruan menyiapkan periode yang terlewat. Setiap pengeluaran membutuhkan konfirmasi.</p>
</section>
<div class="recurring-list">
@forelse($recurring as $item)
    @php
        $id = $item['id_recurring_cost'];
        $archived = !empty($item['deletedAt']);
        $active = !$archived && $item['status'] === 'active';
    @endphp
    <article class="panel recurring-card">
        <div class="section-heading"><div><h2>{{ $item['name'] }}</h2>
            <p>{{ $item['category']['name'] ?? 'Tanpa kategori' }} · {{ $item['interval'] === 'monthly' ? 'Bulanan' : 'Tahunan' }}</p>
        </div><x-status-badge :status="$archived ? 'archived' : $item['status']" /></div>
        @if($active)
            <p>Jadwal berikutnya <strong>{{ !empty($item['end_date']) && $item['next_due_date'] > $item['end_date'] ? 'Selesai' : $item['next_due_date'] }}</strong></p>
        @endif
        @unless($archived)
        <div class="row-actions">
            <a class="button secondary compact-button" href="{{ route('recurring.edit', $id) }}">Edit template</a>
            <form method="post" action="{{ route('recurring.status', $id) }}">@csrf @method('PATCH')
                <input type="hidden" name="status" value="{{ $active ? 'paused' : 'active' }}">
                <button class="button secondary compact-button">{{ $active ? 'Jeda' : 'Lanjutkan' }}</button></form>
            <form method="post" action="{{ route('recurring.destroy', $id) }}" data-confirm data-confirm-title="Arsipkan tagihan?" data-confirm-description="Jadwal baru dihentikan. Tagihan yang sudah jatuh tempo dan riwayat pengeluaran tetap tersedia." data-confirm-label="Arsipkan">@csrf @method('DELETE')
                <button class="button secondary compact-button">Arsipkan</button></form>
        </div>
        @endunless
        <div class="table-scroll" tabindex="0" role="region" aria-label="Jadwal tagihan {{ $item['name'] }}"><table class="expense-table">
            <thead><tr><th>Jatuh tempo</th><th class="amount">Nominal dan kategori</th><th>Status</th><th>Aksi</th></tr></thead>
            <tbody>
            @forelse($item['occurrences'] ?? [] as $row)
                @php
                    $oid = $row['id_occurrence'];
                    $paid = !empty($row['transaction_id']) || $row['status'] === 'paid';
                    $state = $paid ? 'recorded' : ($row['due_date'] < $today ? 'overdue' : ($row['due_date'] === $today ? 'due' : 'upcoming'));
                    $category = $row['snapshot_category']['name'] ?? $item['category']['name'] ?? 'Tanpa kategori';
                    $amount = \App\Support\Money::rupiah(\App\Support\Money::cents($row['amount_snapshot']));
                @endphp
                <tr><td>{{ $row['due_date'] }}<br><small>#{{ $oid }}</small></td><td class="amount">{{ $amount }}<br><small>{{ $category }}</small></td>
                    <td><x-status-badge :status="$state" /></td><td>
                    @if(!empty($row['transaction_id']))
                        <a href="{{ route('expenses.receipt', $row['transaction_id']) }}">Transaksi #{{ $row['transaction_id'] }}</a>
                    @elseif(!$paid && $row['due_date'] <= $today)
                        <details><summary>Konfirmasi tagihan</summary>
                            <p>Catat {{ $amount }} sebagai pengeluaran untuk {{ $item['name'] }} dalam kategori {{ $category }}?</p>
                            <form method="post" action="{{ route('recurring.confirm', [$id,$oid]) }}">@csrf
                                <input type="hidden" name="amount" value="{{ $row['amount_snapshot'] }}">
                                <input type="hidden" name="category_id" value="{{ $row['category_id_snapshot'] ?? $item['category_id'] }}">
                                <button class="button compact-button">Ya, catat pengeluaran</button></form>
                        </details>
                    @elseif($active && !$paid && $row['status'] === 'planned' && empty($row['locked_at']))
                        <details><summary>Edit periode</summary>
                            <form method="post" action="{{ route('recurring.occurrence.edit', [$id,$oid]) }}">@csrf @method('PATCH')
                                <label>Jatuh tempo <input type="date" name="due_date" min="{{ now('Asia/Jakarta')->addDay()->toDateString() }}" value="{{ $row['due_date'] }}" required></label>
                                <label>Nominal (Rp) <input name="amount_snapshot" value="{{ $row['amount_snapshot'] }}" inputmode="decimal" required></label>
                                <p class="field-help">Perubahan hanya berlaku untuk periode #{{ $oid }}.</p>
                                <button class="button secondary compact-button">Simpan periode</button></form>
                        </details>
                    @else — @endif
                    </td></tr>
            @empty<tr><td colspan="4">Belum ada jadwal tersimpan.</td></tr>@endforelse
            </tbody>
        </table></div>
    </article>
@empty
    <section class="panel"><h2>Belum ada biaya rutin</h2><a href="{{ route('recurring.create') }}">Buat tagihan pertama</a></section>
@endforelse
</div>
@endsection
