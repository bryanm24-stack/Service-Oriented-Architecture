@extends('layouts.app')
@section('title', 'Kategori')
@section('content')
<<<<<<< HEAD
<<<<<<< HEAD
<div class="page-heading">
    <div><p class="eyebrow">Rapikan setiap catatan</p><h1>Kategori transaksi</h1>
        <p class="subtitle">Gunakan kategori bawaan atau tambahkan kategori pribadi sesuai kebutuhan.</p></div>
    <span class="tag">{{ count($categories) }} kategori</span>
</div>
<section class="panel category-create" id="tambah-kategori">
    <div class="section-heading"><div><h2>Tambah kategori sendiri</h2><p class="muted small">Kategori ini hanya tersedia untuk akun Anda.</p></div><x-icon name="plus" /></div>
    <form method="post" action="{{ route('categories.store') }}" class="category-create-form">
        @csrf
        <x-form-field name="name" label="Nama kategori" maxlength="100" :required="true" help="Contoh: Gaji sampingan, Langganan musik, atau Perawatan rumah." />
        <button class="button" type="submit">Tambah kategori</button>
    </form>
</section>
<div class="category-grid">
    @forelse ($categories as $category)
    <article class="panel category-card"><span class="stat-icon"><x-icon name="grid" /></span>
        <div><h2>{{ $category['name'] }}</h2><p class="muted small">{{ ($category['user_id'] ?? null) === null ? 'Kategori bawaan / bersama' : 'Kategori pribadi' }}</p>
        @if(($category['user_id'] ?? null) !== null && (int) $category['user_id'] === (int) session('soa.user.id'))
            <a class="text-link" href="{{ route('categories.edit', $category['id']) }}">Kelola kategori</a>
        @endif</div>
    </article>
    @empty
    <section class="panel wide"><x-empty-state title="Belum ada kategori" description="Tambahkan kategori pertama untuk mencatat transaksi." /></section>
    @endforelse
</div>
=======
    <div class="page-heading">
        <div>
            <p class="eyebrow">Rapikan setiap catatan</p>
            <h1>Kategori pengeluaran</h1>
            <p class="subtitle">Kategori bersama untuk pengeluaran dan anggaran.</p>
=======
    <div class="page-heading">
        <div>
            <p class="eyebrow">Rapikan setiap catatan</p>
            <h1>Kategori transaksi</h1>
            <p class="subtitle">Kategori bersama untuk pemasukan, pengeluaran, dan anggaran. Pilih kategori yang paling sesuai dengan catatan Anda.</p>
>>>>>>> parent of a8a7b40 (push fix kategori)
        </div><span class="tag">{{ count($categories) }} kategori</span>
    </div>
    <div class="category-grid">
        @forelse($categories as $category)
            <article class="panel category-card"><span class="stat-icon"><x-icon name="grid" /></span>
                <div>
                    <h2>{{ $category['name'] }}</h2>
                    <p class="muted small">Kategori bersama</p>
                </div>
        </article>@empty<section class="panel wide"><x-empty-state title="Kategori belum tersedia"
<<<<<<< HEAD
                    description="Siapkan kategori melalui API agar pengeluaran dapat dicatat." /></section>
        @endforelse
    </div>
>>>>>>> parent of e140ecf (Push)
=======
                    description="Kategori bawaan tersedia setelah migrasi dijalankan. Administrator dapat menambah atau memperbarui kategori." /></section>
        @endforelse
    </div>
>>>>>>> parent of a8a7b40 (push fix kategori)
@endsection
