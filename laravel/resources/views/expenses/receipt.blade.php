@extends('layouts.app')
@section('title','Rincian transaksi')
@section('content')
@php($period = \Carbon\CarbonImmutable::parse($item['createdAt'])->timezone('Asia/Jakarta')->format('Y-m'))
<section class="panel receipt">
    <h1>Transaksi #{{ $item['id_transaction'] }}</h1>
    <p>{{ $item['catatan'] }}</p>
    <p>{{ $item['category']['name'] ?? 'Tanpa kategori' }} · {{ $item['type'] === 'expense' ? 'Pengeluaran' : 'Pemasukan' }}</p>
    <h2>{{ \App\Support\Money::rupiah(\App\Support\Money::cents($item['nominal'])) }}</h2>
    <p>Dicatat {{ \Carbon\CarbonImmutable::parse($item['createdAt'])->timezone('Asia/Jakarta')->format('d-m-Y H:i') }} WIB</p>
    @if($item['recurring_occurrence_id'] ?? null)<p>Periode tagihan #{{ $item['recurring_occurrence_id'] }}</p>@endif
    <div class="receipt-actions">
        <a class="button secondary" href="{{ route('expenses.index', ['period'=>$period]) }}">Riwayat transaksi</a>
        <a class="button secondary" href="{{ route('dashboard', ['period'=>$period]) }}">Ringkasan bulan ini</a>
        <a class="button" href="{{ route('expenses.pdf', ['period'=>$period]) }}">PDF pengeluaran {{ $period }}</a>
    </div>
</section>
@endsection
