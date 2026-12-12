@extends('layouts.app')
@section('title','Fitur tidak tersedia')
@section('content')
<section class="panel" style="max-width:640px"><p class="eyebrow">Halaman tidak tersedia</p><h1>Fitur ini telah dihapus</h1><p class="subtitle">Versi ini berfokus pada pencatatan transaksi, transaksi berulang, wishlist, dan laporan. Data transaksi Anda tetap tersedia.</p><a class="button secondary" href="{{ route('dashboard') }}">Kembali ke ringkasan</a></section>
@endsection
