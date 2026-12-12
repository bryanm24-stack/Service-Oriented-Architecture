@extends('layouts.app')
@section('title', $recurring?'Edit aturan':'Buat transaksi berulang')
@push('head')
<link rel="stylesheet" href="{{ asset('assets/recurring.v2.css') }}">
<script src="{{ asset('assets/recurring.v2.js') }}" defer></script>
@endpush
@section('content')
<div class="rec-page rec-form-page">
    <a class="back-link" href="{{ $recurring?route('recurring.show',$recurring['id_recurring_cost']):route('recurring.index') }}"><x-icon name="left" />Transaksi berulang</a>
    <div class="rec-heading"><div><h1>{{ $recurring?'Edit aturan':'Buat transaksi berulang' }}</h1><p class="rec-description">Tentukan transaksi dan jadwalnya. Catatan dibuat otomatis tanpa memindahkan uang.</p></div></div>
    @if($recurring && ($recurring['execution_mode'] ?? 'confirmation')!=='automatic')<div class="rec-inline-notice"><x-icon name="info" /><p>Aturan ini sebelumnya memakai konfirmasi. Periksa jenis transaksi dan jadwal berikutnya sebelum mengaktifkan pencatatan otomatis.</p></div>@endif
    <div class="rec-form-layout">
        <form class="rec-form" id="automatic-recurring-form" data-preview-url="{{ route('recurring.preview') }}" method="post" action="{{ $recurring?route('recurring.update',$recurring['id_recurring_cost']):route('recurring.store') }}" data-mutation>
            @csrf @if($recurring) @method('PATCH')<input type="hidden" name="rule_id" value="{{ $recurring['id_recurring_cost'] }}"> @endif
            <input type="hidden" name="start_date" value="{{ $recurring['start_date'] ?? now('Asia/Jakarta')->toDateString() }}">
            <section class="rec-form-section"><div class="rec-section-title"><span>01</span><div><h2>Rincian transaksi</h2><p>Nama dan nominal yang akan muncul pada catatan keuangan.</p></div></div>
                <fieldset class="rec-type-picker"><legend>Jenis transaksi</legend>@foreach(['income'=>'Pemasukan','expense'=>'Pengeluaran'] as $value=>$label)<label><input type="radio" name="type" value="{{ $value }}" @checked(old('type',$recurring['type'] ?? 'expense')===$value) required><span><strong>{{ $label }}</strong><small>{{ $value==='income'?'Gaji, bisnis, atau pendapatan lainnya':'Tagihan, langganan, atau kebutuhan rutin' }}</small></span></label>@endforeach</fieldset>
                <div class="field"><label for="name">Nama aturan</label><input id="name" name="name" maxlength="180" value="{{ old('name',$recurring['name'] ?? '') }}" placeholder="Contoh: Gaji bulanan" required autocomplete="off"></div>
                <div class="rec-field-grid"><div class="field"><label for="amount">Nominal setiap pencatatan</label><x-money-input name="amount" :value="old('amount',$recurring['amount'] ?? '')" required placeholder="5.000.000" /></div>
                <div class="field"><div class="rec-label-row"><label for="category_id">Kategori</label><button type="button" class="text-link" data-open-category-dialog>Tambah kategori</button></div><select id="category_id" name="category_id" required><option value="">Pilih kategori</option>@foreach($categories as $category)<option value="{{ $category['id'] }}" @selected((string)old('category_id',$recurring['category_id'] ?? '')===(string)$category['id'])>{{ $category['name'] }}{{ ($category['user_id'] ?? null)!==null?' · Pribadi':'' }}</option>@endforeach</select></div></div>
            </section>
            <section class="rec-form-section"><div class="rec-section-title"><span>02</span><div><h2>Jadwal pencatatan</h2><p>Gunakan frekuensi yang sesuai dengan transaksi ini.</p></div></div>
                <div class="rec-field-grid"><div class="field"><label for="interval_every">Berulang setiap</label><div class="rec-frequency-input"><input id="interval_every" name="interval_every" type="number" min="1" max="120" value="{{ old('interval_every',$recurring['interval_every'] ?? 1) }}" required aria-label="Jumlah interval"><select name="interval" id="interval" aria-label="Satuan interval">@foreach(['daily'=>'Hari','weekly'=>'Minggu','monthly'=>'Bulan','yearly'=>'Tahun'] as $value=>$label)<option value="{{ $value }}" @selected(old('interval',$recurring['interval'] ?? 'monthly')===$value)>{{ $label }}</option>@endforeach</select></div></div>
                <div class="field"><label for="next_due_date">{{ $recurring?'Tanggal pencatatan berikutnya':'Tanggal pencatatan pertama' }}</label><input type="date" id="next_due_date" name="next_due_date" value="{{ old('next_due_date',$recurring['next_due_date'] ?? now('Asia/Jakarta')->toDateString()) }}" required><p class="field-help">{{ $recurring?'Jika mengganti tanggal, pilih tanggal setelah hari ini. Histori lama tetap tersimpan.':'Tanggal yang sudah lewat akan dicatat saat aturan disimpan.' }}</p></div></div>
                <div class="field rec-end-field"><label for="end_date">Berakhir pada <span class="muted">(opsional)</span></label><input type="date" name="end_date" id="end_date" value="{{ old('end_date',$recurring['end_date'] ?? '') }}"><p class="field-help">Kosongkan jika aturan berlaku sampai dijeda atau dihapus.</p></div>
                @if($recurring)<div class="rec-inline-notice"><x-icon name="info" /><p>Perubahan berlaku untuk jadwal berikutnya. Nama, nominal, dan kategori pada transaksi yang sudah tercatat tetap disimpan.</p></div>@endif
            </section>
            <div class="rec-form-actions"><a class="button secondary" href="{{ route('recurring.index') }}">Batal</a><button class="button" type="submit">{{ $recurring?'Simpan perubahan':'Simpan aturan' }}</button></div>
        </form>
        <aside class="rec-preview" aria-labelledby="rec-preview-title"><div class="rec-preview-heading"><span class="rec-kicker">Ringkasan aturan</span><h2 id="rec-preview-title" data-rec-name>Transaksi baru</h2><div class="rec-preview-amount" data-rec-amount>Rp0</div><p data-rec-frequency>Setiap 1 bulan</p></div><div class="rec-preview-body"><h3>Jadwal berikutnya</h3><p class="rec-preview-help">Periksa tanggal sebelum menyimpan aturan.</p><button class="button secondary full" type="button" id="automatic-preview-button">Lihat jadwal</button><div id="automatic-preview-results" aria-live="polite"><p class="rec-preview-placeholder">Isi rincian transaksi untuk melihat jadwal.</p></div></div><div class="rec-preview-policy"><span class="rec-dot"></span><p>Hari ke-29, 30, atau 31 menyesuaikan akhir bulan. Tanggal awal tetap menjadi acuan bulan berikutnya.</p></div></aside>
    </div>
</div>
<x-category-quick-add target="category_id" />
@endsection
