@extends('layouts.app')
@section('title', 'Ubah kategori pribadi')
@section('content')
<div class="page-heading"><div><a class="back-link" href="{{ route('categories.index') }}">Kembali ke kategori</a>
<h1>Ubah kategori pribadi</h1></div></div>
<section class="panel form-panel"><form method="post" action="{{ route('categories.update', $category['id']) }}">
@csrf @method('PATCH')
<x-form-field name="name" label="Nama kategori" :value="$category['name']" maxlength="100" :required="true" />
<button class="button" type="submit">Simpan perubahan</button></form></section>
<section class="panel form-panel"><p class="muted small">Kategori yang masih dipakai oleh transaksi, anggaran, atau biaya rutin tidak bisa dihapus.</p>
<form method="post" action="{{ route('categories.destroy', $category['id']) }}" data-confirm data-confirm-title="Hapus kategori?" data-confirm-description="Kategori pribadi ini akan dihapus jika belum dipakai.">
@csrf @method('DELETE')<button class="button secondary" type="submit">Hapus kategori</button></form></section>
@endsection
