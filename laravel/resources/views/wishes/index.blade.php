@extends('layouts.app')
@section('title', 'Wish / Cicilan')
@section('content')
    <div class="page-heading">
        <div>
            <p class="eyebrow">Rencana pembelian</p>
            <h1>Wish / Cicilan</h1>
            <p class="subtitle">Rencanakan pembelian secara cash atau cicilan, lalu pantau jadwal pembayarannya.</p>
        </div>
        <a class="button" href="{{ route('wishes.create') }}"><x-icon name="plus" />Tambah Wish</a>
    </div>

    @php
        $totalPlanned = $wishes->where('status', 'planned')->count();
        $totalPaid = $wishes->where('status', 'paid')->count();
        $totalValue = $wishes->sum(fn ($wish) => (float) ($wish['price'] ?? 0));
    @endphp
    <div class="cash-flow-grid">
        <section class="panel metric"><p class="muted small">Total rencana</p><strong>{{ $wishes->count() }}</strong><span class="small muted">Wish tersimpan</span></section>
        <section class="panel metric"><p class="muted small">Belum lunas</p><strong class="expense-value">{{ $totalPlanned }}</strong><span class="small muted">Status Planned</span></section>
        <section class="panel metric"><p class="muted small">Sudah lunas</p><strong class="income-value">{{ $totalPaid }}</strong><span class="small muted">Status Paid</span></section>
    </div>

    <section class="panel">
        <div class="section-heading"><div><h2>Daftar wishlist</h2><p class="muted small">Total nilai rencana {{ \App\Support\Money::rupiah(\App\Support\Money::cents((string) $totalValue)) }}</p></div></div>
        @forelse ($wishes as $wish)
            <article class="panel" style="margin-bottom:16px">
                <div class="section-heading">
                    <div>
                        <h2>{{ $wish['name'] }}</h2>
                        <p class="muted small">{{ $wish['payment_method'] === 'cash' ? 'Pembayaran cash' : 'Pembayaran cicilan' }} · Dibuat {{ \Carbon\CarbonImmutable::parse($wish['createdAt'])->locale('id')->translatedFormat('d M Y') }}</p>
                    </div>
                    <span class="transaction-type {{ $wish['status'] === 'paid' ? 'income-tag' : 'expense-tag' }}">{{ $wish['status'] === 'paid' ? 'Paid' : 'Planned' }}</span>
                </div>
                <div class="cash-flow-grid">
                    <div><p class="muted small">Harga barang</p><strong>{{ \App\Support\Money::rupiah(\App\Support\Money::cents((string) $wish['price'])) }}</strong></div>
                    @if ($wish['payment_method'] === 'installment')
                        @php
                            $payments = collect($wish['payments'] ?? []);
                            $paidCents = $payments->sum(fn ($payment) => \App\Support\Money::cents((string) $payment['amount']));
                            $priceCents = \App\Support\Money::cents((string) $wish['price']);
                            $interestCents = \App\Support\Money::cents((string) ($wish['interest_total'] ?? '0.00'));
                            $totalPlanCents = $priceCents + $interestCents;
                            $remainingCents = max(0, $totalPlanCents - $paidCents);
                            $downPaymentRecorded = $payments->contains('payment_type', 'down_payment');
                        @endphp
                        <div><p class="muted small">Uang muka</p><strong>{{ \App\Support\Money::rupiah(\App\Support\Money::cents((string) $wish['down_payment'])) }}</strong></div>
                        <div><p class="muted small">Bunga nominal flat / tahun</p><strong>{{ number_format((float) ($wish['interest_rate'] ?? 0), 2, ',', '.') }}%</strong></div>
                        <div><p class="muted small">Total bunga</p><strong>{{ \App\Support\Money::rupiah($interestCents) }}</strong></div>
                        <div><p class="muted small">Total rencana termasuk bunga</p><strong>{{ \App\Support\Money::rupiah($totalPlanCents) }}</strong></div>
                        <div><p class="muted small">Total sudah dibayar</p><strong>{{ \App\Support\Money::rupiah($paidCents) }}</strong></div>
                        <div><p class="muted small">Sisa</p><strong>{{ \App\Support\Money::rupiah($remainingCents) }}</strong></div>
                        <div><p class="muted small">Tenor</p><strong>{{ $wish['tenor_months'] }} bulan</strong></div>
                    @endif
                </div>
                @if ($wish['payment_method'] === 'installment')
                    @if ((float) $wish['down_payment'] > 0 && ! $downPaymentRecorded && $wish['status'] !== 'paid')
                        <form method="post" action="{{ route('wishes.down-payment.pay', $wish['id_wish']) }}" data-mutation style="margin-top:12px">
                            @csrf<input type="hidden" name="idempotency_key" value="{{ (string) \Illuminate\Support\Str::uuid() }}">
                            <button class="button secondary compact-button" type="submit">Catat Pembayaran DP</button>
                        </form>
                    @elseif ($downPaymentRecorded)
                        <p class="muted small">DP sudah dicatat sebagai pengeluaran.</p>
                    @endif
                    <div class="table-scroll" style="margin-top:16px">
                        <table class="expense-table">
                            <thead><tr><th>Periode</th><th>Jatuh tempo</th><th>Nominal</th><th>Status</th><th>Aksi</th></tr></thead>
                            <tbody>
                                @foreach (($wish['installment_schedules'] ?? []) as $schedule)
                                    <tr>
                                        <td>Cicilan {{ $schedule['period_number'] }}</td>
                                        <td>{{ \Carbon\CarbonImmutable::parse($schedule['due_date'])->locale('id')->translatedFormat('d M Y') }}</td>
                                        <td>{{ \App\Support\Money::rupiah(\App\Support\Money::cents((string) $schedule['amount_snapshot'])) }}</td>
                                        <td><span class="transaction-type {{ $schedule['status'] === 'paid' ? 'income-tag' : 'expense-tag' }}">{{ $schedule['status'] === 'paid' ? 'Paid' : 'Planned' }}</span></td>
                                        <td>
                                            @if ($schedule['status'] === 'planned')
                                                <form method="post" action="{{ route('wishes.installments.pay', [$wish['id_wish'], $schedule['id_installment']]) }}" data-mutation>
                                                    @csrf<input type="hidden" name="idempotency_key" value="{{ (string) \Illuminate\Support\Str::uuid() }}"><button class="button secondary compact-button" type="submit">Catat Pembayaran</button>
                                                </form>
                                            @else
                                                <span class="muted small">Tercatat · Transaksi #{{ $schedule['transaction_id'] }}</span>
                                            @endif
                                        </td>
                                    </tr>
                                @endforeach
                            </tbody>
                        </table>
                    </div>
                @else
                    @if ($wish['status'] === 'planned')
                        <form method="post" action="{{ route('wishes.pay', $wish['id_wish']) }}" style="margin-top:16px" data-mutation>
                            @csrf<input type="hidden" name="idempotency_key" value="{{ (string) \Illuminate\Support\Str::uuid() }}">
                            <label for="actual-amount-{{ $wish['id_wish'] }}">Harga beli aktual (Rp)</label>
                            <input id="actual-amount-{{ $wish['id_wish'] }}" name="actual_amount" type="number" min="0.01" step="0.01" max="9999999999999.99" value="{{ $wish['price'] }}" required>
                            <p class="muted small">Konfirmasi ini hanya mencatat satu pengeluaran. Bukan transfer atau pemindahan uang.</p>
                            <button class="button" type="submit"><x-icon name="check" />Catat Pembelian Cash</button>
                        </form>
                    @elseif (!empty($wish['paid_transaction_id']))
                        <p class="muted small">Transaksi pembayaran #{{ $wish['paid_transaction_id'] }}</p>
                    @endif
                @endif
                <div class="row-actions" style="margin-top:14px">
                    @if ($wish['status'] === 'planned' && collect($wish['installment_schedules'] ?? [])->where('status', 'paid')->isEmpty())
                        <a class="button secondary compact-button" href="{{ route('wishes.edit', $wish['id_wish']) }}"><x-icon name="edit" />Edit</a>
                        <form method="post" action="{{ route('wishes.destroy', $wish['id_wish']) }}" data-confirm>
                            @csrf @method('DELETE')<button class="button secondary compact-button" type="submit"><x-icon name="trash" />Hapus</button>
                        </form>
                    @endif
                </div>
            </article>
        @empty
            <x-empty-state title="Belum ada wishlist" description="Tambahkan barang yang ingin dibeli dan tentukan metode pembayaran cash atau cicilan." />
            <a class="button empty-action" href="{{ route('wishes.create') }}"><x-icon name="plus" />Buat Wish pertama</a>
        @endforelse
    </section>
@endsection
