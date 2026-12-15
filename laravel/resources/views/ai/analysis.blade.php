@extends('layouts.app')

@section('title', 'Analisis AI')

@push('head')
<link rel="stylesheet" href="{{ asset('assets/ai-chat.v1.css') }}?v=20261215-2">
@endpush

@section('content')

@php
    $chatMessages = $activeChat['messages'] ?? [];
    $hasChat = count($chatMessages) > 0;

    $selectedLength = old(
        'answer_length',
        (int) $wallet['available_tokens'] < 1600 ? 'short' : 'normal'
    );
@endphp

<div class="ai-chat-shell">

    {{-- SIDEBAR --}}
    <aside class="ai-chat-sidebar">

        <div class="ai-sidebar-top">

            <a href="{{ route('dashboard') }}" class="ai-sidebar-brand">
                <span class="ai-brand-mark">✦</span>

                <span>
                    Asisten AI
                    <small>ProjectSOA</small>
                </span>
            </a>

            <form method="POST" action="{{ route('ai.new-chat') }}">
                @csrf

                <button type="submit" class="ai-new-chat">
                    <span>＋</span>
                    Chat baru
                </button>
            </form>

        </div>

        <div class="ai-history-heading">
            Riwayat percakapan
        </div>

        <nav class="ai-history-list">

           
        @forelse($chats ?? [] as $id => $item)

            <div class="ai-history-row">

                <a
                    class="ai-history-item {{ ($activeChatId ?? null) === $id ? 'active' : '' }}"
                    href="{{ route('ai.analysis', ['chat' => $id]) }}"
                    title="{{ $item['title'] }}"
                >
                    <span class="ai-history-icon">▤</span>
                    <span class="ai-history-title">{{ $item['title'] }}@if(!empty($item['is_demo'])) <small>· Demo</small>@endif</span>
                </a>

                <form
                    method="POST"
                    action="{{ route('ai.delete-chat', ['chat' => $id]) }}"
                    class="ai-delete-chat-form"
                    onsubmit="return confirm('Hapus percakapan ini? Pesan di dalamnya tidak dapat dipulihkan.');"
                >
                    @csrf
                    @method('DELETE')

                    <button
                        type="submit"
                        class="ai-delete-chat"
                        title="Hapus percakapan"
                        aria-label="Hapus percakapan {{ $item['title'] }}"
                    >
                        <x-icon name="trash" />
                        <span class="sr-only">Hapus percakapan</span>
                    </button>
                </form>

            </div>

        @empty
            <p class="ai-history-empty">
                Belum ada percakapan. <br>
                Mulai chat baru untuk bertanya tentang kondisi keuanganmu.
            </p>
        @endforelse


        </nav>

        <div class="ai-sidebar-bottom">

            <div class="ai-sidebar-balance">

                <span>Saldo tersedia</span>

                <strong>
                    {{ number_format((int) $wallet['available_tokens'], 0, ',', '.') }}

                    <small>token</small>
                </strong>

            </div>

            <a href="{{ route('tokens.wallet') }}">
                Riwayat & penggunaan token
                <span>↗</span>
            </a>

        </div>

    </aside>


    {{-- MAIN CHAT --}}
    <section class="ai-chat-main">


        <header class="ai-chat-topbar">

            <div>
                <span class="ai-online-dot"></span>

                <strong>Analisis AI</strong>

                <span class="ai-model-label">
                    Asisten keuangan
                </span>
            </div>

            <a href="{{ route('tokens.index') }}" class="ai-token-link">
                ＋ Beli token
            </a>

        </header>


        {{-- AREA PERCAKAPAN --}}
        <div class="ai-conversation" id="aiConversation">
        @if(!empty($activeChat['is_demo']))<div class="alert notice" role="status">Contoh percakapan simulasi. Mengirim pertanyaan baru tetap memakai provider dan kuota akun.</div>@endif

            @if(!$hasChat)

                {{-- HALAMAN AWAL --}}
                <div class="ai-welcome">

                    <div class="ai-welcome-symbol">
                        ✦
                    </div>

                    <p class="ai-welcome-eyebrow">
                        ASISTEN KEUANGAN PRIBADI
                    </p>

                    <h1>
                        Apa yang ingin kamu
                        <br>
                        <span>pahami hari ini?</span>
                    </h1>

                    <p class="ai-welcome-description">
                        Tanyakan kondisi keuanganmu. <br>

                        Biar AI yang membantu menganalisis pemasukan dan
                        pengeluaran, dan memberikan insight
                        berdasarkan transaksi akunmu.
                    </p>

                    <div class="ai-suggestions">

                        <button
                            type="button"
                            data-ai-prompt="Analisis pengeluaran saya bulan ini dan temukan kategori dengan pengeluaran terbesar."
                        >

                            <span>↗</span>

                            <strong>
                                Analisis pengeluaran
                            </strong>

                            <small>
                                Temukan kategori terbesar
                            </small>

                        </button>


                        <button
                            type="button"
                            data-ai-prompt="Bagaimana kondisi arus kas saya bulan ini? Apakah pemasukan lebih besar dari pengeluaran?"
                        >

                            <span>⌁</span>

                            <strong>
                                Cek arus kas
                            </strong>

                            <small>
                                Pahami pemasukan dan pengeluaran
                            </small>

                        </button>


                        <button
                            type="button"
                            data-ai-prompt="Berikan saran realistis agar saya bisa menghemat pengeluaran bulan ini."
                        >

                            <span>✧</span>

                            <strong>
                                Tips menghemat
                            </strong>

                            <small>
                                Dapatkan saran yang realistis
                            </small>

                        </button>

                    </div>

                </div>

            @else

                {{-- RIWAYAT PESAN --}}
                <div class="ai-message-list">

                    @foreach($chatMessages as $message)

                        {{-- PESAN USER --}}
                        <article class="ai-message ai-user-message">

                            <div class="ai-avatar user-avatar">
                                {{ mb_strtoupper(mb_substr(session('soa.user.name', 'U'), 0, 1)) }}
                            </div>

                            <div class="ai-message-content">

                                <div class="ai-message-author">
                                    Kamu
                                </div>

                                <div class="ai-message-bubble">
                                    {{ $message['question'] }}
                                </div>

                            </div>

                        </article>


                        {{-- JAWABAN AI --}}
                        <article class="ai-message ai-assistant-message">

                            <div class="ai-avatar assistant-avatar">
                                ✦
                            </div>

                            <div class="ai-message-content">

                                <div class="ai-message-author">
                                    Asisten AI
                                </div>

                                @if(($message['status'] ?? '') === 'needs_reconciliation')

                                    <div class="ai-pending-notice">
                                        {{ $message['message'] ?? 'Permintaan sedang menunggu pemeriksaan penggunaan token. Periksa riwayat kuota sebelum mencoba kembali.' }}
                                    </div>

                                @else

                                    <div class="ai-answer-text">
                                        {!! nl2br(e($message['answer'] ?? 'Jawaban belum tersedia.')) !!}
                                    </div>

                                @endif

                                @if(!empty($message['usage']))

                                    <div class="ai-message-meta">

                                        {{ number_format((int)($message['usage']['actual_tokens'] ?? 0), 0, ',', '.') }}

                                        token digunakan

                                    </div>

                                @endif

                            </div>

                        </article>

                    @endforeach

                </div>

            @endif

        </div>


        {{-- SALDO TOKEN HABIS --}}
        @if((int) $wallet['available_tokens'] < 1)

            <div class="ai-no-token">

                <strong>
                    Saldo token tidak mencukupi.
                </strong>

                <a href="{{ route('tokens.index') }}">
                    Beli paket token
                </a>

                untuk melanjutkan percakapan.

            </div>

        @endif


        {{-- INPUT CHAT --}}
        <div class="ai-composer-wrap">

            <form
                method="POST"
                action="{{ route('ai.analyze') }}"
                class="ai-composer"
                id="aiChatForm"
            >

                @csrf

                <input
                    type="hidden"
                    name="idempotency_key"
                    value="{{ (string) \Illuminate\Support\Str::uuid() }}"
                >

                <input
                    type="hidden"
                    name="chat_id"
                    value="{{ $activeChatId ?? '' }}"
                >

                <textarea
                    name="question"
                    id="aiQuestion"
                    rows="1"
                    maxlength="6000"
                    placeholder="Tanyakan sesuatu tentang keuanganmu..."
                    required
                    minlength="8"
                    @disabled((int) $wallet['available_tokens'] < 1)
                >{{ old('question') }}</textarea>


                <div class="ai-composer-tools">

                    <div class="ai-composer-options">

                        <label title="Periode transaksi">

                            <span>◷</span>

                            <input
                                type="month"
                                name="period"
                                value="{{ old('period', $period) }}"
                                required
                            >

                        </label>


                        <label title="Panjang jawaban">

                            <span>☷</span>

                            <select name="answer_length">

                                <option value="short"
                                    @selected($selectedLength === 'short')>
                                    Singkat
                                </option>

                                <option value="normal"
                                    @selected($selectedLength === 'normal')>
                                    Normal
                                </option>

                                <option value="detailed"
                                    @selected($selectedLength === 'detailed')>
                                    Rinci
                                </option>

                            </select>

                        </label>

                    </div>


                    <button
                        class="ai-send-button"
                        type="submit"
                        aria-label="Kirim pertanyaan"
                        @disabled((int) $wallet['available_tokens'] < 1)
                    >
                        ↑
                    </button>

                </div>

            </form>


            <p class="ai-composer-disclaimer">
                AI dapat membuat kesalahan.
                Periksa kembali insight sebelum mengambil keputusan keuangan.
            </p>

        </div>

    </section>

</div>


@push('scripts')
<script src="{{ asset('assets/ai-chat.v1.js') }}" defer></script>
@endpush

@endsection
