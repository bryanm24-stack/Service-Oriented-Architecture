<?php

namespace App\Http\Controllers;

use App\Services\FinanceApi;
use Illuminate\Http\Request;

final class PlanningController extends Controller
{
    private const MONEY = 'regex:/^(?:0|[1-9]\d{0,12})(?:\.\d{1,2})?$/D';

    public function index(FinanceApi $api)
    {
        return view('planning.index', $api->planning());
    }

    public function account(Request $request, FinanceApi $api)
    {
        \App\Support\Money::normalizeInputs($request, ['opening_balance']);
        $values = $request->validate(['name' => 'required|string|max:80', 'opening_balance' => ['required', self::MONEY]]);
        $api->saveManualAccount($values);
        return to_route('planning.index')->with('success', 'Saldo awal rekening disimpan.');
    }

    public function create()
    {
        return view('planning.goal', ['goal' => null]);
    }

    public function edit(int $id, FinanceApi $api)
    {
        return view('planning.goal', ['goal' => $api->savingsGoal($id)]);
    }

    private function goalInput(Request $request): array
    {
        \App\Support\Money::normalizeInputs($request, ['amount_target', 'amount_saved']);
        return $request->validate([
            'name' => 'required|string|max:100',
            'amount_target' => ['required', self::MONEY, 'numeric', 'gt:0'],
            'amount_saved' => ['required', self::MONEY],
            'target_month' => ['required', 'date_format:Y-m'],
        ]);
    }

    public function store(Request $request, FinanceApi $api)
    {
        $api->createSavingsGoal($this->goalInput($request));
        return to_route('planning.index')->with('success', 'Target tabungan ditambahkan.');
    }

    public function update(int $id, Request $request, FinanceApi $api)
    {
        $api->updateSavingsGoal($id, $this->goalInput($request));
        return to_route('planning.index')->with('success', 'Target dan estimasi bulanan diperbarui.');
    }

    public function destroy(int $id, FinanceApi $api)
    {
        $api->deleteSavingsGoal($id);
        return to_route('planning.index')->with('success', 'Target dihapus. Saldo rekening tidak berubah.');
    }
}
