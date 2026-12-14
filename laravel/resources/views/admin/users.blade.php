@extends('layouts.app')
@section('title', 'Kelola pengguna')
@push('head')
    <link rel="stylesheet" href="{{ asset('assets/admin-users.css') }}">
@endpush
@section('content')
<div class="page-heading">
    <div>
        <p class="eyebrow">Administrator</p>
        <h1>Kelola pengguna</h1>
        <p class="subtitle">Blokir mengakhiri semua sesi. Tagihan otomatis Midtrans tetap berjalan sampai dibatalkan.</p>
    </div>
</div>
<form method="get" class="catalog-filter">
    <x-form-field name="search" label="Nama atau email" type="search" :value="$filters['search']" maxlength="255" />
    <x-form-field name="status" label="Status akun">
        <select name="status" id="status">
            @foreach(['all' => 'Semua akun', 'active' => 'Aktif', 'banned' => 'Diblokir'] as $value => $label)
                <option value="{{ $value }}" @selected($filters['status'] === $value)>{{ $label }}</option>
            @endforeach
        </select>
    </x-form-field>
    <button type="submit" class="button">Terapkan</button>
    <a href="{{ route('admin.users.index') }}" class="button secondary">Reset</a>
</form>
<section class="panel user-directory">
    <x-data-table caption="Akses pengguna dan langganan terakhir" :columns="['Pengguna', 'Status akun', 'Langganan AI', 'Tindakan']"
        :empty="$users->isEmpty()" empty-title="Pengguna tidak ditemukan" empty-description="Coba kata kunci atau status akun lain.">
        @foreach($users as $user)
            @php
                $blocked = !empty($user['banned_at']);
                $sub = $user['subscription'];
                $action = $blocked ? 'Buka blokir' : 'Blokir';
            @endphp
            <tr>
                <td>
                    <strong class="table-name">{{ $user['name'] }}</strong>
                    <span class="muted small">{{ $user['email'] }}</span>
                </td>
                <td>
                    <span class="user-field muted small">Akun</span>
                    <x-status-badge :status="$blocked ? 'banned' : 'active'" />
                    @if($blocked)
                        <div class="muted small">{{ \Illuminate\Support\Carbon::parse($user['banned_at'])->timezone('Asia/Jakarta')->format('d M Y H:i') }} WIB</div>
                    @endif
                </td>
                <td>
                    <span class="user-field muted small">Langganan AI</span>
                    @if($sub)
                        <strong class="table-name">{{ $sub['name'] }}</strong>
                        <x-status-badge :status="$sub['status']" />
                        @if($sub['period_ends_at'])
                            <div class="small muted">Akhir periode {{ \Illuminate\Support\Carbon::parse($sub['period_ends_at'])->timezone('Asia/Jakarta')->format('d M Y H:i') }} WIB</div>
                        @endif
                    @else
                        <span class="muted">Belum berlangganan</span>
                    @endif
                </td>
                <td>
                    @if($user['role'] === 'user')
                        <form method="post" action="{{ route('admin.users.ban', $user['id']) }}" data-confirm
                            data-confirm-title="{{ $action }} akun?"
                            data-confirm-description="{{ $user['email'] }} · {{ $blocked ? 'Pengguna perlu login ulang.' : 'Semua sesi akan diakhiri. Tagihan otomatis yang aktif tetap berjalan.' }}"
                            data-confirm-label="{{ $action }}">
                            @csrf @method('PATCH')
                            <input type="hidden" name="banned" value="{{ $blocked ? '0' : '1' }}">
                            <button type="submit" class="button compact-button {{ $blocked ? 'secondary' : 'destructive' }}"
                                aria-label="{{ $action }} {{ $user['email'] }}">{{ $action }}</button>
                        </form>
                    @else
                        <span class="small muted">Administrator</span>
                    @endif
                </td>
            </tr>
        @endforeach
    </x-data-table>
    @include('partials.catalog-pagination', ['paginator' => $users, 'label' => 'pengguna'])
</section>
@endsection
