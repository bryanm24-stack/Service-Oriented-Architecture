@extends('layouts.app')
@section('title', 'Transaksi berulang')
@push('head')
<link rel="stylesheet" href="{{ asset('assets/recurring.v2.css') }}">
@endpush
@section('content')
@php
    $active=$recurring->filter(fn($r)=>empty($r['deletedAt']) && $r['status']==='active' && (($r['execution_mode'] ?? 'confirmation')==='automatic') && empty($r['completed']));
    $next=$active->filter(fn($r)=>empty($r['end_date']) || $r['next_due_date']<=$r['end_date'])->sortBy('next_due_date')->first();
@endphp
<div class="rec-page">
    <div class="rec-heading">
        <div><p class="rec-breadcrumb">Keuangan / Otomatisasi</p><h1>Transaksi berulang</h1><p class="rec-description">Atur sekali. Pemasukan dan pengeluaran tercatat sesuai jadwal.</p></div>
        <a class="button" href="{{ route('recurring.create') }}"><x-icon name="plus" />Buat aturan</a>
    </div>
    <div class="rec-stats" aria-label="Ringkasan aturan">
        <div><span>Aturan otomatis aktif</span><strong>{{ $active->count() }}<small>aturan</small></strong></div>
        <div><span>Pemasukan terjadwal</span><strong>{{ $active->where('type','income')->count() }}<small>aturan</small></strong></div>
        <div><span>Pengeluaran terjadwal</span><strong>{{ $active->where('type','expense')->count() }}<small>aturan</small></strong></div>
        <div><span>Jadwal terdekat</span><strong class="rec-next-stat">{{ $next ? \Carbon\CarbonImmutable::parse($next['next_due_date'],'Asia/Jakarta')->locale('id')->translatedFormat('d M Y') : 'Belum ada' }}</strong></div>
    </div>
    <section class="rec-ledger">
        <div class="rec-tabs" aria-label="Tampilan transaksi berulang">
            <a href="{{ route('recurring.index',array_merge(request()->except('tab'),['tab'=>'rules'])) }}" @class(['is-current'=>$tab==='rules']) @if($tab==='rules') aria-current="page" @endif>Aturan</a>
            <a href="{{ route('recurring.index',array_merge(request()->except('tab'),['tab'=>'history'])) }}" @class(['is-current'=>$tab==='history']) @if($tab==='history') aria-current="page" @endif>Riwayat pencatatan</a>
        </div>
        <form class="rec-filters" method="get" action="{{ route('recurring.index') }}">
            <input type="hidden" name="tab" value="{{ $tab }}">
            <label class="rec-search"><span class="sr-only">Cari aturan</span><input type="search" name="search" value="{{ $filters['search'] ?? '' }}" placeholder="Cari nama aturan…" maxlength="100"></label>
            <label><span class="sr-only">Jenis transaksi</span><select name="type"><option value="">Semua jenis</option><option value="income" @selected(($filters['type'] ?? '')==='income')>Pemasukan</option><option value="expense" @selected(($filters['type'] ?? '')==='expense')>Pengeluaran</option></select></label>
            <label><span class="sr-only">Status aturan</span><select name="status"><option value="">Semua status</option><option value="active" @selected(($filters['status'] ?? '')==='active')>Aktif</option><option value="paused" @selected(($filters['status'] ?? '')==='paused')>Dijeda</option><option value="archived" @selected(($filters['status'] ?? '')==='archived')>Arsip</option></select></label>
            <button class="button secondary compact-button" type="submit">Terapkan</button>
        </form>
        @if($tab==='rules')
        <div class="rec-table-wrap" tabindex="0" role="region" aria-label="Daftar aturan transaksi berulang">
            <table class="rec-table"><thead><tr><th>Aturan</th><th>Nominal</th><th>Frekuensi</th><th>Pencatatan berikutnya</th><th>Status</th><th><span class="sr-only">Tindakan</span></th></tr></thead><tbody>
            @forelse($recurring as $rule)
                @php
                    $id=$rule['id_recurring_cost'];$archived=!empty($rule['deletedAt']);$auto=($rule['execution_mode'] ?? 'confirmation')==='automatic';
                    $finished=$rule['completed'] ?? (!empty($rule['end_date']) && $rule['next_due_date']>$rule['end_date']);
                    $state=$archived?'archived':($rule['status']==='paused'?'paused':($finished?'completed':(!$auto?'review':'active')));
                    $income=($rule['type'] ?? 'expense')==='income';
                @endphp
                <tr><td><div class="rec-rule-name"><span class="rec-direction {{ $income?'is-income':'is-expense' }}" aria-hidden="true">{{ $income?'↙':'↗' }}</span><div><a href="{{ route('recurring.show',$id) }}">{{ $rule['name'] }}</a><span>{{ $income?'Pemasukan':'Pengeluaran' }} · {{ $rule['category']['name'] ?? 'Tanpa kategori' }}</span></div></div></td>
                    <td class="rec-amount">{{ \App\Support\Money::displayDecimal((string)$rule['amount']) }}</td>
                    <td>{{ $rule['schedule_label'] ?? 'Setiap '.($rule['interval_every'] ?? 1).' '.(['daily'=>'hari','weekly'=>'minggu','monthly'=>'bulan','yearly'=>'tahun'][$rule['interval']]) }}</td>
                    <td><span class="rec-date">{{ $archived || $rule['status']==='paused' || $finished ? '—' : \Carbon\CarbonImmutable::parse($rule['next_due_date'],'Asia/Jakarta')->locale('id')->translatedFormat('d M Y') }}</span>@if(!$archived && $rule['status']==='active' && !$finished && $rule['next_due_date']<=$today)<small class="rec-processing">Menunggu proses otomatis</small>@endif</td>
                    <td><x-status-badge :status="$state" /></td>
                    <td><div class="rec-row-actions"><a class="rec-view-link" href="{{ route('recurring.show',$id) }}">Detail</a>@unless($archived)<details class="rec-actions"><summary aria-label="Tindakan untuk {{ $rule['name'] }}">⋯</summary><div><a href="{{ route('recurring.edit',$id) }}">{{ $auto?'Edit aturan':'Atur otomatis' }}</a><form method="post" action="{{ route('recurring.status',$id) }}">@csrf @method('PATCH')<input type="hidden" name="status" value="{{ $rule['status']==='active'?'paused':'active' }}"><button type="submit">{{ $rule['status']==='active'?'Jeda aturan':'Lanjutkan aturan' }}</button></form><form method="post" action="{{ route('recurring.destroy',$id) }}" data-confirm data-confirm-title="Hapus aturan ini?" data-confirm-description="Pencatatan berikutnya dihentikan. Transaksi yang sudah tercatat tetap tersimpan." data-confirm-label="Hapus aturan">@csrf @method('DELETE')<button class="rec-danger" type="submit">Hapus aturan</button></form></div></details>@endunless</div></td>
                </tr>
            @empty<tr><td colspan="6"><div class="rec-empty"><x-icon name="calendar" /><h2>{{ request()->hasAny(['search','type','status'])?'Tidak ada aturan yang cocok':'Mulai dari transaksi yang berulang' }}</h2><p>Jadwalkan gaji, pemasukan bisnis, tagihan listrik, atau biaya langganan.</p><a class="button secondary" href="{{ route('recurring.create') }}">Buat aturan pertama</a></div></td></tr>@endforelse
            </tbody></table>
        </div>
        @else
        <div class="rec-table-wrap" tabindex="0" role="region" aria-label="Riwayat transaksi yang tercatat"><table class="rec-table"><thead><tr><th>Tanggal transaksi</th><th>Nama saat dicatat</th><th>Jenis</th><th>Nominal</th><th>Sumber</th><th>Referensi</th></tr></thead><tbody>
        @forelse($history as $entry)<tr><td class="rec-date">{{ \Carbon\CarbonImmutable::parse($entry['transaction_date'] ?? $entry['due_date'],'Asia/Jakarta')->locale('id')->translatedFormat('d M Y') }}</td><td>{{ $entry['rule_name'] }}</td><td><span class="rec-kind {{ $entry['type']==='income'?'is-income':'is-expense' }}">{{ $entry['type']==='income'?'Pemasukan':'Pengeluaran' }}</span></td><td class="rec-amount">{{ \App\Support\Money::displayDecimal((string)$entry['amount_snapshot']) }}</td><td>{{ !empty($entry['recorded_automatically'])?'Otomatis':'Konfirmasi pembayaran' }}</td><td><a href="{{ route('expenses.receipt',$entry['transaction_id']) }}">#{{ $entry['transaction_id'] }}</a></td></tr>
        @empty<tr><td colspan="6"><div class="rec-empty"><h2>Belum ada pencatatan</h2><p>Transaksi akan muncul di sini saat jadwalnya tiba.</p></div></td></tr>@endforelse
        </tbody></table></div>
        @endif
        <div class="rec-table-footer"><span>{{ $tab==='history'?$history->count().' transaksi terbaru':$recurring->count().' aturan' }}</span><span>Zona waktu Asia/Jakarta</span></div>
    </section>
    <div class="rec-footnote"><x-icon name="info" /><p>Pencatatan berjalan saat server aktif. Jadwal yang terlewat diproses saat server kembali berjalan, menggunakan tanggal jadwal aslinya.</p></div>
</div>
@endsection
