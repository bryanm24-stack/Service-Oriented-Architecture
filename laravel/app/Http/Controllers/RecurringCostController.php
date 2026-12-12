<?php

namespace App\Http\Controllers;

use App\Services\FinanceApi;
use App\Support\Money;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\View\View;

class RecurringCostController extends Controller
{
    public function index(Request $request, FinanceApi $api): View
    {
        $filters = $request->validate([
            'status'=>['nullable','in:active,paused,archived'], 'type'=>['nullable','in:income,expense'],
            'search'=>['nullable','string','max:100'], 'tab'=>['nullable','in:rules,history'],
        ]);
        $tab=$filters['tab'] ?? 'rules';
        $query = array_filter(['include_archived'=>'true','type'=>$filters['type'] ?? null,'search'=>$filters['search'] ?? null]);
        if (in_array($filters['status'] ?? '', ['active','paused'], true)) $query['status']=$filters['status'];
        $recurring=collect($api->recurringCosts($query));
        if (($filters['status'] ?? '')==='archived') $recurring=$recurring->filter(fn($r)=>!empty($r['deletedAt']));
        elseif ($tab!=='history') $recurring=$recurring->filter(fn($r)=>empty($r['deletedAt']));
        $today=now('Asia/Jakarta')->toDateString();
        $history=$recurring->flatMap(fn($rule)=>collect($rule['occurrences'] ?? [])->filter(fn($o)=>!empty($o['transaction_id']))
            ->map(fn($o)=>[...$o,'rule_id'=>$rule['id_recurring_cost'],'rule_name'=>$o['name_snapshot'] ?? $rule['name'],'type'=>$o['type_snapshot'] ?? $rule['type'] ?? 'expense']))
            ->sortByDesc(fn($o)=>($o['transaction_date'] ?? $o['due_date']).'-'.str_pad((string)$o['id_occurrence'],12,'0',STR_PAD_LEFT))->take(50);
        $tab=$filters['tab'] ?? 'rules';
        return view('recurring.index',compact('recurring','history','filters','today','tab'));
    }

    public function show(int $id, FinanceApi $api): View
    {
        return view('recurring.show',['recurring'=>$api->recurringCost($id),'today'=>now('Asia/Jakarta')->toDateString()]);
    }

    public function create(FinanceApi $api): View
    {
        return view('recurring.form',['recurring'=>null,'categories'=>$api->categories()]);
    }

    public function edit(int $id, FinanceApi $api): View
    {
        return view('recurring.form',['recurring'=>$api->recurringCost($id),'categories'=>$api->categories()]);
    }

    public function store(Request $request, FinanceApi $api): RedirectResponse
    {
        $rule=$api->createRecurringCost($this->validated($request));
        return to_route('recurring.show',$rule['id_recurring_cost'])->with('success','Aturan disimpan. Transaksi akan dicatat otomatis sesuai jadwal.');
    }

    public function update(int $id, Request $request, FinanceApi $api): RedirectResponse
    {
        $api->updateRecurringCost($id,$this->validated($request,true));
        return to_route('recurring.show',$id)->with('success','Aturan diperbarui. Transaksi yang sudah tercatat tetap memakai rincian sebelumnya.');
    }

    public function preview(Request $request, FinanceApi $api): JsonResponse
    {
        $values=$this->validated($request);
        if ($request->filled('rule_id')) $values['rule_id']=(int)$request->validate(['rule_id'=>['required','integer','min:1']])['rule_id'];
        return response()->json(['data'=>$api->recurringPreview($values)]);
    }

    public function status(int $id, Request $request, FinanceApi $api): RedirectResponse
    {
        $values=$request->validate(['status'=>['required','in:active,paused']]);
        $api->setRecurringStatus($id,$values['status']);
        return to_route('recurring.index')->with('success',$values['status']==='paused'
            ? 'Aturan dijeda. Tidak ada pencatatan baru selama jeda.'
            : 'Aturan aktif kembali. Jadwal selama jeda dilewati.');
    }

    public function destroy(int $id, FinanceApi $api): RedirectResponse
    {
        $api->archiveRecurringCost($id);
        return to_route('recurring.index')->with('success','Aturan dihapus dari daftar aktif. Riwayat transaksinya tetap tersimpan.');
    }

    public function run(FinanceApi $api): RedirectResponse
    {
        $result=$api->runRecurring();
        return back()->with('success',$result['processed'] ? 'Jadwal yang tersedia sudah diproses.' : 'Semua jadwal sudah sesuai.');
    }

    // Compatibility for schedules created before automatic recording was introduced.
    public function confirm(int $id,int $occurrence,Request $request,FinanceApi $api): RedirectResponse
    {
        $values=$request->validate(['amount'=>['required','numeric','gt:0','decimal:0,2'],'category_id'=>['required','integer','min:1']]);
        $api->confirmRecurring($id,$occurrence,$values);
        return to_route('recurring.show',$id)->with('success','Transaksi dicatat.');
    }

    public function editOccurrence(int $id,int $occurrence,Request $request,FinanceApi $api): RedirectResponse
    {
        Money::normalizeInputs($request,['amount_snapshot']);
        $values=$request->validate(['due_date'=>['required','date_format:Y-m-d'],'amount_snapshot'=>['required','numeric','gt:0','decimal:0,2']]);
        $api->editOccurrence($id,$occurrence,$values);
        return to_route('recurring.show',$id)->with('success','Satu jadwal mendatang diperbarui.');
    }

    private function validated(Request $request,bool $partial=false): array
    {
        Money::normalizeInputs($request,['amount']);
        if (!$partial) $request->merge(['start_date'=>$request->input('next_due_date')]);
        $rules=[
            'name'=>['required','string','min:1','max:180'], 'type'=>['required','in:income,expense'],
            'amount'=>['required','string','regex:/^\d{1,13}(?:\.\d{1,2})?$/D','numeric','gt:0'],
            'category_id'=>['required','integer','min:1'], 'interval'=>['required','in:daily,weekly,monthly,yearly'],
            'interval_every'=>['required','integer','min:1','max:120'],
            'start_date'=>['required','date_format:Y-m-d'], 'next_due_date'=>['required','date_format:Y-m-d','after_or_equal:start_date'],
            'end_date'=>['nullable','date_format:Y-m-d','after_or_equal:next_due_date'],
        ];
        $values=$request->validate($rules);
        $values['amount']=Money::decimal(Money::cents($values['amount']));
        $values['category_id']=(int)$values['category_id'];$values['interval_every']=(int)$values['interval_every'];
        $values['execution_mode']='automatic';
        return $values;
    }
}
