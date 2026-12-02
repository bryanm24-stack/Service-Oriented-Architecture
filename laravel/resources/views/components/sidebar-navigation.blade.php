@props(['context' => 'desktop'])
@php
    $groups = [
        [
            'label' => 'Keuangan',
            'icon' => 'wallet',
<<<<<<< HEAD
<<<<<<< HEAD
            'patterns' => ['expenses.*', 'budgets.*', 'categories.*', 'wishes.*', 'planning.*', 'recurring.*', 'recommendations.*'],
=======
            'patterns' => ['expenses.*', 'budgets.*', 'categories.*', 'wishes.*', 'recurring.*', 'bank.*', 'recommendations.*'],
>>>>>>> parent of e140ecf (Push)
=======
            'patterns' => ['expenses.*', 'budgets.*', 'categories.*', 'wishes.*', 'recurring.*', 'recommendations.*'],
>>>>>>> parent of a8a7b40 (push fix kategori)
            'items' => [
                ['label' => 'Transaksi', 'route' => 'expenses.index', 'patterns' => ['expenses.*']],
                ['label' => 'Anggaran', 'route' => 'budgets.index', 'patterns' => ['budgets.*']],
                ['label' => 'Wish & cicilan', 'route' => 'wishes.index', 'patterns' => ['wishes.*']],
                ['label' => 'Biaya rutin', 'route' => 'recurring.index', 'patterns' => ['recurring.*']],
                ['label' => 'Bank & mutasi', 'route' => 'bank.index', 'patterns' => ['bank.*']],
                ['label' => 'Tips keuangan', 'route' => 'recommendations.index', 'patterns' => ['recommendations.*']],
                ['label' => 'Kategori', 'route' => 'categories.index', 'patterns' => ['categories.*']],
            ],
        ],
        [
            'label' => 'AI & Token',
            'icon' => 'sparkle',
            'patterns' => ['ai.*', 'tokens.*', 'token-purchases.*'],
            'items' => [
                ['label' => 'Analisis AI', 'route' => 'ai.analysis', 'patterns' => ['ai.*']],
                ['label' => 'Kuota & pemakaian', 'route' => 'tokens.wallet', 'patterns' => ['tokens.wallet']],
                ['label' => 'Paket token', 'route' => 'tokens.index', 'patterns' => ['tokens.index', 'tokens.new-order']],
                ['label' => 'Riwayat pembelian', 'route' => 'token-purchases.index', 'patterns' => ['token-purchases.*']],
            ],
        ],
    ];
    if (session('soa.user.role') === 'admin') {
        $groups[] = [
            'label' => 'Administrator',
            'icon' => 'shield',
            'patterns' => ['admin.*'],
            'items' => [
                ['label' => 'Kelola paket', 'route' => 'admin.bundles.index', 'patterns' => ['admin.bundles.*']],
                ['label' => 'Kelola kategori', 'route' => 'admin.categories.index', 'patterns' => ['admin.categories.*']],
            ],
        ];
    }
@endphp
<nav class="sidebar-navigation" aria-label="{{ $context === 'desktop' ? 'Navigasi utama' : 'Navigasi menu' }}" data-sidebar-navigation>
    <a class="navigation-link {{ request()->routeIs('dashboard') ? 'active' : '' }}"
        href="{{ route('dashboard') }}" @if(request()->routeIs('dashboard')) aria-current="page" @endif>
        <span class="navigation-icon"><x-icon name="home" /></span><span>Ringkasan</span>
    </a>
    <div class="navigation-groups">
        @foreach($groups as $group)
            @php($groupActive = request()->routeIs(...$group['patterns']))
            <details class="navigation-group {{ $groupActive ? 'is-current' : '' }}"
                name="navigation-{{ $context }}" @if($groupActive) open @endif>
                <summary class="navigation-group-toggle">
                    <span class="navigation-icon"><x-icon :name="$group['icon']" /></span>
                    <span class="navigation-group-label">{{ $group['label'] }}</span>
                    <x-icon name="right" class="navigation-chevron" />
                </summary>
                <div class="navigation-submenu">
                    @foreach($group['items'] as $item)
                        @php($itemActive = request()->routeIs(...$item['patterns']))
                        <a class="navigation-sublink {{ $itemActive ? 'active' : '' }}"
                            href="{{ route($item['route']) }}" @if($itemActive) aria-current="page" @endif>
                            <span class="navigation-dot" aria-hidden="true"></span><span>{{ $item['label'] }}</span>
                        </a>
                    @endforeach
                </div>
            </details>
        @endforeach
    </div>
    <div class="navigation-utility">
        <a class="navigation-link {{ request()->routeIs('application') ? 'active' : '' }}"
            href="{{ route('application') }}" @if(request()->routeIs('application')) aria-current="page" @endif>
            <span class="navigation-icon"><x-icon name="phone" /></span><span>Aplikasi</span>
        </a>
    </div>
</nav>
