@extends('layouts.app')
@section('title', 'Koneksi data')
@section('content')
    @php
        $period = request()->query('period');
        $retryPeriod = request()->routeIs('dashboard') && is_string($period)
            && preg_match('/^\d{4}-(0[1-9]|1[0-2])$/D', $period);
    @endphp
    <section class="panel error-panel">
        <span class="app-icon"><x-icon name="offline" /></span>
        <p class="eyebrow">{{ $retryPeriod ? 'Ringkasan · '.$period : 'Koneksi data' }}</p>
        <h1>Belum bisa memuat data.</h1>
        <p>{{ $message }}</p>
        <a class="button" href="{{ route('dashboard', $retryPeriod ? ['period' => $period] : []) }}">Coba kembali</a>
        <a class="text-link" href="{{ route('application') }}">Tentang aplikasi</a>
    </section>
@endsection
