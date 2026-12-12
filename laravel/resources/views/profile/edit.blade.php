@extends('layouts.app')
@section('title','Pengaturan akun')
@push('head')<link rel="stylesheet" href="{{ asset('assets/profile.v1.css') }}">@endpush
@section('content')
<div class="settings-page">
    <div class="settings-heading"><p class="settings-kicker">Akun pribadi</p><h1>Pengaturan akun</h1><p>Kelola profil, tampilan, dan keamanan akun Anda.</p></div>
    <div class="settings-layout">
        <nav class="settings-nav" aria-label="Bagian pengaturan"><a href="#profil">Profil & tampilan</a><a href="#keamanan">Keamanan</a></nav>
        <div class="settings-sections">
            <section class="settings-panel" id="profil" aria-labelledby="profile-title">
                <div class="settings-panel-heading"><h2 id="profile-title">Profil & tampilan</h2><p>Informasi akun dan tampilan yang Anda gunakan.</p></div>
                <form method="post" action="{{ route('profile.update') }}" class="settings-form" data-mutation>
                    @csrf @method('PATCH')
                    <div class="settings-identity"><span class="profile-avatar" aria-hidden="true">{{ mb_strtoupper(mb_substr($user['name'],0,1)) }}</span><div><strong>{{ $user['name'] }}</strong><span>{{ ($user['role'] ?? '')==='admin'?'Administrator':'Pengguna' }}</span></div></div>
                    <div class="field"><label for="profile-name">Nama tampilan</label><input id="profile-name" name="name" value="{{ old('name',$user['name']) }}" required maxlength="255" autocomplete="name" @error('name') aria-invalid="true" @enderror>@error('name')<p class="field-error">{{ $message }}</p>@enderror</div>
                    <div class="field"><label for="profile-email">Email akun</label><input id="profile-email" type="email" value="{{ $user['email'] }}" readonly autocomplete="username"><p class="field-help">Alamat email digunakan untuk masuk ke akun.</p></div>
                    <fieldset class="appearance-field"><legend>Tampilan</legend><p>Pratinjau langsung. Simpan perubahan untuk menerapkan pilihan pada akun.</p><div class="appearance-options">
                        @foreach(['light'=>['Terang','sun'],'dark'=>['Malam','moon'],'system'=>['Ikuti perangkat','monitor']] as $value=>$option)
                        <label class="appearance-choice"><input type="radio" name="theme" value="{{ $value }}" @checked(old('theme',$user['theme'] ?? 'system')===$value) data-theme-choice required><span class="appearance-icon"><x-icon :name="$option[1]" /></span><span>{{ $option[0] }}</span></label>
                        @endforeach
                    </div></fieldset>
                    <div class="settings-actions"><span>Zona waktu finansial: Asia/Jakarta</span><button class="button" type="submit">Simpan perubahan</button></div>
                </form>
            </section>
            <section class="settings-panel" id="keamanan" aria-labelledby="security-title">
                <div class="settings-panel-heading"><h2 id="security-title">Ganti password</h2><p>Masukkan password saat ini untuk mengamankan perubahan.</p></div>
                <form method="post" action="{{ route('profile.password') }}" class="settings-form" data-mutation>
                    @csrf @method('PATCH')
                    <div class="field"><label for="current-password">Password saat ini</label><input id="current-password" type="password" name="current_password" autocomplete="current-password" maxlength="100" required @error('current_password') aria-invalid="true" @enderror>@error('current_password')<p class="field-error">{{ $message }}</p>@enderror</div>
                    <div class="settings-field-grid"><div class="field"><label for="new-password">Password baru</label><input id="new-password" type="password" name="new_password" autocomplete="new-password" minlength="8" maxlength="100" required><p class="field-help">Minimal 8 karakter. Gunakan password yang berbeda dari sebelumnya.</p></div><div class="field"><label for="new-password-confirmation">Ulangi password baru</label><input id="new-password-confirmation" type="password" name="new_password_confirmation" autocomplete="new-password" minlength="8" maxlength="100" required></div></div>
                    <div class="settings-security-note"><x-icon name="shield" /><p>Setelah password diganti, semua sesi akan diakhiri. Masuk kembali dengan password baru.</p></div>
                    <div class="settings-actions"><span>Password tidak ditampilkan kembali.</span><button class="button secondary" type="submit">Ganti password</button></div>
                </form>
            </section>
        </div>
    </div>
</div>
@endsection
