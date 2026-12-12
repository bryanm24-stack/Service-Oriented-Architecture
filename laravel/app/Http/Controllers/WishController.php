<?php

namespace App\Http\Controllers;

use App\Services\FinanceApi;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\View\View;

class WishController extends Controller
{
    public function index(FinanceApi $api): View
    {
        $wishes = collect($api->wishes());

        return view('wishes.index', compact('wishes'));
    }

    public function show(int $id, FinanceApi $api): View
    {
        return view('wishes.show', ['wish' => $api->wish($id)]);
    }

    public function create(): View
    {
        return view('wishes.form', ['wish' => null]);
    }

    public function store(Request $request, FinanceApi $api): RedirectResponse
    {
        $values = $this->validated($request);
        $wish = $api->createWish($values);

        return to_route('wishes.show', $wish['id_wish'])->with('success', 'Rencana pembelian berhasil ditambahkan.');
    }

    public function edit(int $id, FinanceApi $api): View
    {
        return view('wishes.form', ['wish' => $api->wish($id)]);
    }

    public function update(int $id, Request $request, FinanceApi $api): RedirectResponse
    {
        $api->updateWish($id, $this->validated($request));

        return to_route('wishes.show', $id)->with('success', 'Rencana pembelian berhasil diperbarui.');
    }

    public function destroy(int $id, FinanceApi $api): RedirectResponse
    {
        $api->deleteWish($id);

        return to_route('wishes.index')->with('success', 'Wish berhasil dihapus.');
    }

    public function payCash(int $id, Request $request, FinanceApi $api): RedirectResponse
    {
        \App\Support\Money::normalizeInputs($request, ['actual_amount']);
        $values = $request->validate(['actual_amount' => ['required', 'numeric', 'gt:0', 'decimal:0,2'], 'idempotency_key' => ['required', 'uuid']]);
        $api->payCashWish($id, (string) $values['actual_amount'], $values['idempotency_key']);

        return to_route('wishes.show', $id)->with('success', 'Pembelian cash dicatat sebagai satu transaksi pengeluaran.');
    }

    public function payDownPayment(int $id, Request $request, FinanceApi $api): RedirectResponse
    {
        $values = $request->validate(['idempotency_key' => ['required', 'uuid']]);
        $api->payDownPayment($id, $values['idempotency_key']);
        return to_route('wishes.show', $id)->with('success', 'Uang muka dicatat sebagai transaksi pengeluaran.');
    }

    public function payInstallment(int $id, int $installmentId, Request $request, FinanceApi $api): RedirectResponse
    {
        $values = $request->validate(['idempotency_key' => ['required', 'uuid']]);
        $api->payInstallment($id, $installmentId, $values['idempotency_key']);

        return to_route('wishes.show', $id)->with('success', 'Pembayaran cicilan dicatat sebagai transaksi pengeluaran.');
    }

    private function validated(Request $request): array
    {
        \App\Support\Money::normalizeInputs($request, ['price', 'down_payment']);
        $values = $request->validate([
            'name' => ['required', 'string', 'min:2', 'max:180'],
            'price' => ['required', 'numeric', 'gt:0', 'decimal:0,2'],
            'payment_method' => ['required', 'in:cash,installment'],
            'down_payment' => ['nullable', 'numeric', 'min:0', 'decimal:0,2'],
            'interest_rate' => ['nullable', 'numeric', 'min:0', 'max:100', 'decimal:0,2'],
            'tenor_type' => ['nullable', 'in:months,years'],
            'tenor_value' => ['nullable', 'integer', 'min:1', 'max:120'],
        ]);

        $method = $values['payment_method'];
        if ($method === 'cash') {
            $values['down_payment'] = 0;
            $values['interest_rate'] = 0;
            unset($values['tenor_type'], $values['tenor_value']);
        } else {
            $down = \App\Support\Money::cents((string) ($values['down_payment'] ?? '0'));
            if ($down >= \App\Support\Money::cents((string) $values['price'])) {
                throw \Illuminate\Validation\ValidationException::withMessages([
                    'down_payment' => 'Uang muka harus lebih kecil dari harga barang.',
                ]);
            }
            if (empty($values['tenor_type']) || empty($values['tenor_value'])) {
                throw \Illuminate\Validation\ValidationException::withMessages([
                    'tenor_value' => 'Pilih tenor bulan atau tahun dan isi jumlah periodenya.',
                ]);
            }
            if ($values['tenor_type'] === 'years' && (int) $values['tenor_value'] > 10) {
                throw \Illuminate\Validation\ValidationException::withMessages([
                    'tenor_value' => 'Tenor maksimal 10 tahun.',
                ]);
            }
            $values['tenor_'.$values['tenor_type']] = (int) $values['tenor_value'];
            $values['interest_rate'] = (float) ($values['interest_rate'] ?? 0);
            unset($values['tenor_type'], $values['tenor_value']);
        }

        return $values;
    }
}
