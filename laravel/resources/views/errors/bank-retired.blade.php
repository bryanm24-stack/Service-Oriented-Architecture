@extends('layouts.app')
@section('title', 'Pencatatan manual')
@section('content')
<section class="panel">
    <p class="eyebrow">Pencatatan keuangan</p>
    <h1>Gunakan transaksi manual</h1>
    <p class="subtitle">Fitur bank dan impor mutasi sudah dihentikan. Catat pemasukan dan pengeluaran langsung di aplikasi.</p>
    <div class="row-actions">
        <a class="button" href="{{ route('expenses.create', ['type' => 'expense']) }}">Catat pengeluaran</a>
        <a class="button secondary" href="{{ route('expenses.create', ['type' => 'income']) }}">Catat pemasukan</a>
    </div>
</section>
@endsection
