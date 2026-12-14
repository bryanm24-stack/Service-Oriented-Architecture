@extends('layouts.app')
@section('title', $wish ? 'Edit rencana' : 'Rencana baru')
@section('content')
@php
    $method = old('payment_method', $wish['payment_method'] ?? 'cash');
    $interestMethod = old('interest_method', $wish['interest_method'] ?? 'flat');
    $manual = old('manual_schedule', collect($wish['installment_schedules'] ?? [])->map(fn($row)=>['due_date'=>$row['due_date'],'principal'=>$row['principal_snapshot'] ?? '0.00','interest'=>$row['interest_snapshot'] ?? '0.00'])->all());
@endphp
<div class="page-heading"><div><a class="back-link" href="{{ route('wishes.index') }}"><x-icon name="left" />Wish & cicilan</a><h1>{{ $wish ? 'Edit rencana' : 'Rencana pembelian baru' }}</h1><p class="subtitle">Tentukan target, lalu pilih cara Anda menyiapkan dananya.</p></div></div>
<form method="post" action="{{ $wish ? route('wishes.update', $wish['id_wish']) : route('wishes.store') }}" data-mutation id="wish-form" data-preview-url="{{ route('wishes.preview') }}">
@csrf @if($wish) @method('PUT') @endif
<div class="wish-form-layout">
<section class="panel wish-form-panel">
    <div class="section-heading"><h2>Detail rencana</h2><span class="muted small">01</span></div>
    <div class="field"><label for="name">Nama barang</label><input id="name" name="name" maxlength="180" required value="{{ old('name', $wish['name'] ?? '') }}" placeholder="Contoh: Laptop kerja">@error('name')<p class="field-error">{{ $message }}</p>@enderror</div>
    <div class="field"><label for="price">Harga target (Rp)</label><x-money-input name="price" :value="old('price', $wish['price'] ?? '')" required /><p class="field-help">Harga beli aktual dapat dikonfirmasi saat barang dibeli.</p></div>
    <div class="field"><label for="payment_method">Cara pembelian</label><select id="payment_method" name="payment_method"><option value="cash" @selected($method==='cash')>Tunai — kumpulkan tabungan terlebih dahulu</option><option value="installment" @selected($method==='installment')>Cicilan — catat pembayaran per periode</option></select></div>
    <div class="wish-flow-note" data-cash-explanation><strong>Tabung → dana cukup → konfirmasi pembelian</strong><p>Tambahkan tabungan kapan saja. Pengeluaran dicatat satu kali setelah Anda mengonfirmasi barang sudah dibeli.</p></div>
    <div id="installment-fields" @if($method!=='installment') hidden @endif>
        <div class="section-heading wish-form-section"><h2>Pengaturan cicilan</h2><span class="muted small">02</span></div>
        <div class="field"><label for="down_payment">Uang muka (Rp)</label><x-money-input name="down_payment" :value="old('down_payment', $wish['down_payment'] ?? '0.00')" /></div>
        <div class="wish-form-pair"><div class="field"><label for="tenor_value">Lama cicilan</label><input id="tenor_value" name="tenor_value" type="number" min="1" max="120" value="{{ old('tenor_value', $wish['tenor_months'] ?? 12) }}"></div><div class="field"><label for="tenor_type">Satuan</label><select id="tenor_type" name="tenor_type"><option value="months" @selected(old('tenor_type')!=='years')>Bulan</option><option value="years" @selected(old('tenor_type')==='years')>Tahun</option></select></div></div>
        <div class="field"><label for="interest_method">Cara menghitung bunga</label><select name="interest_method" id="interest_method">
            <option value="flat" @selected($interestMethod==='flat')>Flat — bunga dari pokok awal</option>
            <option value="effective" @selected($interestMethod==='effective')>Efektif — angsuran menurun</option>
            <option value="annuity" @selected($interestMethod==='annuity')>Anuitas — total angsuran relatif tetap</option>
            <option value="manual" @selected($interestMethod==='manual')>Sesuai tagihan — isi nominal tiap periode</option>
        </select><p class="field-help" id="interest-help">Tanpa bunga? Pilih Flat dan isi 0%. Gunakan metode yang tertulis di perjanjian cicilan.</p></div>
        <div class="field" data-rate-field><label for="interest_rate">Suku bunga nominal per tahun (%)</label><input id="interest_rate" name="interest_rate" type="number" min="0" max="100" step="0.01" value="{{ old('interest_rate', $wish['interest_rate'] ?? '0.00') }}"><p class="field-help">0% untuk tanpa bunga. Perhitungan bulanan menggunakan suku bunga tahunan ÷ 12.</p></div>
        <div data-manual-fields @if($interestMethod!=='manual') hidden @endif>
            <div class="section-heading"><h3>Jadwal sesuai tagihan</h3><button class="button secondary compact-button" type="button" data-generate-schedule>Susun jadwal</button></div>
            <p class="field-help">Isi pokok dan bunga dari tagihan. Bunga periode yang belum dibayar dapat diperbarui kemudian. Total pokok harus sama dengan harga dikurangi uang muka.</p>
            <div class="table-scroll"><table class="data-table manual-schedule"><thead><tr><th>Periode</th><th>Jatuh tempo</th><th>Pokok (Rp)</th><th>Bunga (Rp)</th></tr></thead><tbody data-manual-rows>
            @foreach($manual as $i=>$row)<tr><td>{{ $i+1 }}</td><td><input type="date" name="manual_schedule[{{ $i }}][due_date]" value="{{ $row['due_date'] }}"></td><td><input inputmode="decimal" name="manual_schedule[{{ $i }}][principal]" value="{{ $row['principal'] }}"></td><td><input inputmode="decimal" name="manual_schedule[{{ $i }}][interest]" value="{{ $row['interest'] }}"></td></tr>@endforeach
            </tbody></table></div>
        </div>
        <button class="button secondary" type="button" data-wish-preview>Hitung rincian angsuran</button>
        <p class="field-help">Gunakan pratinjau untuk memeriksa nominal sebelum menyimpan.</p>
    </div>
    <div class="form-actions"><a class="button secondary" href="{{ route('wishes.index') }}">Batal</a><button class="button" type="submit">{{ $wish ? 'Simpan perubahan' : 'Buat rencana' }}</button></div>
</section>
<aside class="panel wish-preview" aria-live="polite"><p class="eyebrow">Rincian rencana</p><h2 data-preview-title>{{ $method==='installment' ? 'Periksa angsuran Anda' : 'Mulai dari target yang jelas' }}</h2><p class="muted" data-preview-description>Tabungan dan pembayaran ditampilkan terpisah agar progresnya mudah dibaca.</p><div data-wish-preview-result></div></aside>
</div>
</form>
@endsection
@push('scripts')<script src="{{ asset('assets/wishes.v2.js') }}" defer></script>@endpush
