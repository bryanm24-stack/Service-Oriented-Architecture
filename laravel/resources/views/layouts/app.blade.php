<!doctype html>
@php
    $appearance=session('soa.user.theme') ?? request()->cookie('soa_appearance','system');
    $appearance=in_array($appearance,['system','light','dark'],true)?$appearance:'system';
@endphp
<html lang="id" data-theme-preference="{{ $appearance }}" data-theme="{{ $appearance==='dark'?'dark':'light' }}">

<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
    <meta name="theme-color" content="#0f766e">
    <meta name="description" content="Catat pemasukan, pengeluaran, transaksi berulang dan wishlist dalam satu akun.">
    <meta name="apple-mobile-web-app-capable" content="yes">
    <meta name="apple-mobile-web-app-status-bar-style" content="default">
    <script src="{{ asset('assets/theme.v1.js') }}"></script>
    <title>@yield('title', 'Keuangan') · ProjectSOA</title>
    <link rel="manifest" href="{{ asset('manifest.webmanifest') }}">
    <link rel="icon" href="{{ asset('icons/icon.svg') }}" type="image/svg+xml">
    <link rel="apple-touch-icon" href="{{ asset('icons/apple-touch-icon.png') }}">
    <link rel="stylesheet" href="{{ asset('assets/app.v1.css') }}">
    <link rel="stylesheet" href="{{ asset('assets/navigation.v1.css') }}">
    <link rel="stylesheet" href="{{ asset('assets/wishes.v1.css') }}">
    <script src="{{ asset('assets/app.v1.js') }}" defer></script>
    <script src="{{ asset('assets/navigation.v1.js') }}" defer></script>
    <script src="{{ asset('assets/category.v1.js') }}" defer></script>
    <script src="{{ asset('assets/payment-watch.v1.js') }}" defer></script>
    @stack('head')
    <link rel="stylesheet" href="{{ asset('assets/theme.v1.css') }}">
    <link rel="stylesheet" href="{{ asset('assets/professional.v1.css') }}?v=20261215-2">
</head>

<body @if(session('recurring_recorded')) data-recurring-recorded @endif>
    <a class="skip-link" href="#main-content">Lewati ke konten</a>
    <div class="app-shell">
        <aside class="sidebar">
            <a class="brand" href="{{ route('dashboard') }}"><span class="brand-mark"><x-icon
                        name="wallet" /></span><span>ProjectSOA<small>Keuangan pribadi</small></span></a>
            <p class="sidebar-caption">Menu utama</p>
            <x-sidebar-navigation context="desktop" />
        </aside>
        <div class="workspace">
            <header class="topbar">
                <div class="mobile-header">
                    <button type="button" class="icon-button navigation-menu-button" data-open-navigation
                        aria-controls="navigation-dialog" aria-expanded="false" aria-haspopup="dialog" aria-label="Buka menu navigasi">
                        <x-icon name="menu" />
                    </button>
                    <a class="mobile-brand" href="{{ route('dashboard') }}"><span class="brand-mark"><x-icon name="wallet" /></span>ProjectSOA</a>
                </div>
                <span class="desktop-label">Ruang keuangan pribadi</span>
                <div class="topbar-actions"><a href="{{ route('profile.edit') }}" class="profile-link" aria-label="Pengaturan akun {{ session('soa.user.name') }}"><span aria-hidden="true">{{ mb_strtoupper(mb_substr(session('soa.user.name','U'),0,1)) }}</span><strong>{{ session('soa.user.name') }}</strong></a>
                    <form method="post" action="{{ route('logout') }}">@csrf<button
                            class="button secondary compact-button" type="submit">Keluar</button></form>
                </div>
            </header>
            <noscript>
                <details class="navigation-fallback">
                    <summary>Semua menu</summary>
                    <x-sidebar-navigation context="fallback" />
                </details>
            </noscript>
            <main id="main-content" class="main-content" tabindex="-1">

                <div class="offline-banner" data-offline hidden role="status"><x-icon name="offline" />Koneksi
                    terputus. Perubahan belum bisa disimpan.</div>
                @if (session('success'))
                    <div class="alert success" role="status"><x-icon name="check" />{{ session('success') }}</div>
                @endif
                @foreach (['notice', 'warning'] as $tone)
                    @if (session($tone))
                        <div class="alert {{ $tone }}" role="status"><x-icon name="info" />{{ session($tone) }}</div>
                    @endif
                @endforeach
                @if (session('error'))
                    <div class="alert danger" role="alert"><x-icon name="info" />{{ session('error') }}</div>
                @endif
                @if ($errors->any())
                    <div class="alert danger" role="alert"><x-icon name="info" />
                        <div><strong>Periksa kembali isian Anda.</strong>
                            <ul>
                                @foreach ($errors->all() as $error)
                                    <li>{{ $error }}</li>
                                @endforeach
                            </ul>
                        </div>
                    </div>
                @endif
                @yield('content')
            </main>
            <footer class="page-footer">ProjectSOA <span>·</span> Keuangan pribadi · Asia/Jakarta</footer>
        </div>
    </div>
    @php
        $financeActive = request()->routeIs('expenses.*', 'categories.*', 'wishes.*', 'recurring.*');
        $aiActive = request()->routeIs('ai.*', 'tokens.*', 'token-purchases.*');
    @endphp
    <nav class="bottom-nav" aria-label="Navigasi mobile">
        <a href="{{ route('dashboard') }}" class="{{ request()->routeIs('dashboard') ? 'active' : '' }}"
            @if(request()->routeIs('dashboard')) aria-current="page" @endif><x-icon name="home" /><span>Ringkasan</span></a>
        <a href="{{ route('expenses.index') }}" class="{{ $financeActive && !request()->routeIs('expenses.create') ? 'active' : '' }}"
            @if($financeActive && !request()->routeIs('expenses.create')) aria-current="page" @endif><x-icon name="wallet" /><span>Keuangan</span></a>
        <a class="add-nav" href="{{ route('expenses.create') }}" aria-label="Tambah transaksi"
            @if(request()->routeIs('expenses.create')) aria-current="page" @endif><span class="add-nav-icon"><x-icon name="plus" /></span><span>Tambah</span></a>
        <a href="{{ route('ai.analysis') }}" class="{{ $aiActive ? 'active' : '' }}"
            @if($aiActive) aria-current="page" @endif><x-icon name="sparkle" /><span>AI</span></a>
        <button type="button" data-open-navigation aria-controls="navigation-dialog" aria-expanded="false" aria-haspopup="dialog"
            class="{{ request()->routeIs('admin.*') ? 'active' : '' }}"><x-icon name="menu" /><span>Menu</span></button>
    </nav>
    <dialog id="navigation-dialog" class="navigation-dialog" aria-labelledby="navigation-title">
        <div class="navigation-dialog-heading">
            <span class="brand-mark"><x-icon name="wallet" /></span>
            <h2 id="navigation-title">Menu</h2>
            <button class="icon-button" type="button" data-close-dialog aria-label="Tutup menu navigasi" autofocus><x-icon name="close" /></button>
        </div>
        <x-sidebar-navigation context="mobile" />
        <div class="navigation-account"><span>Akun aktif</span><strong>{{ session('soa.user.name') }}</strong></div>
    </dialog>
    <dialog id="confirm-dialog" class="dialog" aria-labelledby="confirm-title">
        <div class="dialog-icon"><x-icon name="trash" /></div>
        <h2 id="confirm-title">Hapus transaksi?</h2>
        <p data-confirm-description>Catatan ini akan dihapus dari daftar transaksi Anda.</p>
        <div class="dialog-actions"><button type="button" class="button secondary"
                data-close-dialog>Batal</button><button type="button" class="button destructive"
                data-confirm-delete>Ya, hapus</button></div>
    </dialog>
    <dialog id="install-dialog" class="dialog" aria-labelledby="install-title">
        <div class="dialog-icon"><x-icon name="phone" /></div>
        <h2 id="install-title">Bawa ke layar utama</h2>
        <p>Di Android, buka menu browser lalu pilih <strong>Instal aplikasi</strong> atau <strong>Tambahkan ke layar
                utama</strong>. Di iPhone, buka Safari, pilih <strong>Bagikan</strong>, lalu <strong>Tambah ke Layar
                Utama</strong>.</p>
        <p class="muted small">Pemasangan memerlukan HTTPS, atau localhost saat pengembangan.</p><button
            type="button" class="button full" data-close-dialog>Mengerti</button>
    </dialog>

    @stack('scripts')
</body>

</html>
