@extends('layouts.app')
@section('title', $goal ? 'Ubah target tabungan' : 'Tambah target tabungan')
@section('content')
<div class="page-heading"><div><a href="{{ route('planning.index') }}" class="back-link">Kembali ke rekening &amp; target</a>
    <h1>{{ $goal ? 'Ubah target tabungan' : 'Tambah target tabungan' }}</h1>
    <p class="subtitle">Estimasi bulanan = sisa target dibagi bulan yang tersedia, dibulatkan ke atas ke rupiah penuh.</p></div></div>
<section class="panel form-panel">
<form method="post" action="{{ $goal ? route('planning.update', $goal['id']) : route('planning.store') }}">@csrf
    @if($goal) @method('PUT') @endif
    <x-form-field name="name" label="Nama target" placeholder="Uang muka rumah" maxlength="100" :value="$goal['name'] ?? ''" :required="true" />
    <x-form-field name="amount_target" label="Jumlah yang dibutuhkan (Rp)" inputmode="decimal" :value="$goal['amount_target'] ?? ''" :required="true" />
    <x-form-field name="amount_saved" label="Total dana yang sudah terkumpul (Rp)" inputmode="decimal" :value="$goal['amount_saved'] ?? '0'" :required="true" help="Isi total saat ini, bukan tambahan setoran." />
    <x-form-field name="target_month" type="month" label="Bulan target dicapai" :value="$goal['target_month'] ?? ''" :required="true" />
    <button class="button" type="submit">Simpan target</button>
</form>
@if($goal)
<form method="post" action="{{ route('planning.destroy', $goal['id']) }}" data-confirm data-confirm-title="Hapus target?" data-confirm-description="Hanya rencana ini yang dihapus. Saldo rekening tetap sama.">
    @csrf @method('DELETE') <button class="button secondary" type="submit">Hapus target</button>
</form>
@endif
</section>
@endsection
