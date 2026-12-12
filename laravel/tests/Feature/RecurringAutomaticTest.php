<?php
namespace Tests\Feature;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

final class RecurringAutomaticTest extends TestCase
{
    private function fixture(): array
    {
        return ['id_recurring_cost'=>71,'name'=>'Pendapatan bisnis','amount'=>'6000000.01','type'=>'income','execution_mode'=>'automatic',
            'interval'=>'monthly','interval_every'=>2,'schedule_label'=>'Setiap 2 bulan','status'=>'active','start_date'=>'2026-10-31','next_due_date'=>'2026-12-31','end_date'=>null,
            'category_id'=>1,'category'=>['name'=>'Pendapatan'],'occurrences'=>[
                ['id_occurrence'=>1,'due_date'=>'2026-10-31','amount_snapshot'=>'5000000.00','name_snapshot'=>'Gaji bulanan','type_snapshot'=>'income','recorded_automatically'=>true,'transaction_id'=>9],
                ['id_occurrence'=>2,'due_date'=>'2026-12-31','amount_snapshot'=>'6000000.01','name_snapshot'=>'Pendapatan bisnis','type_snapshot'=>'income','transaction_id'=>null],
            ]];
    }
    private function signed(?array $rule=null): static
    {
        $r=$rule ?? $this->fixture();
        Http::preventStrayRequests();
        Http::fake([
            '*/auth/me'=>Http::response(['user'=>['id'=>3,'name'=>'Kenneth Demo','role'=>'user']]),
            '*/categories'=>Http::response(['data'=>[['id'=>1,'name'=>'Pendapatan','user_id'=>3]]]),
            '*/recurring-costs/preview'=>Http::response(['data'=>[['due_date'=>'2026-12-31','amount_snapshot'=>'6000000.01'],['due_date'=>'2027-02-28','amount_snapshot'=>'6000000.01']]]),
            '*/recurring-costs/71'=>Http::response(['data'=>$r]),
            '*/recurring-costs*'=>fn($request)=>Http::response(['data'=>$request->method()==='POST'?$r:[$r]],$request->method()==='POST'?201:200),
        ]);
        return $this->withSession(['soa'=>['access_token'=>'test-token','refresh_token'=>'test-refresh','user'=>['id'=>3,'name'=>'Kenneth Demo']]]);
    }
    public function test_rules_and_history_distinguish_current_rule_from_recorded_snapshot(): void
    {
        $this->signed()->get('/app/recurring-costs')->assertOk()->assertSee('Transaksi berulang')->assertSee('Setiap 2 bulan')->assertSee('Rp6.000.000,01')->assertSee('Aktif');
        $this->get('/app/recurring-costs?tab=history')->assertOk()->assertSee('Gaji bulanan')->assertSee('Rp5.000.000')->assertSee('Otomatis')->assertDontSee('Rp6.000.000,01');
        $this->get('/app/recurring-costs/71')->assertOk()->assertSee('Gaji bulanan')->assertSee('Pendapatan bisnis')->assertSee('Rp5.000.000')->assertSee('Rp6.000.000,01')->assertSee('Sudah dicatat')->assertSee('Mendatang');
    }
    public function test_archived_detail_and_history_remain_readable_without_edit_action(): void
    {
        $r=$this->fixture();$r['deletedAt']='2026-12-12T01:00:00Z';
        $this->signed($r)->get('/app/recurring-costs/71')->assertOk()->assertSee('Arsip')->assertSee('Gaji bulanan')->assertDontSee('Edit aturan');
        $this->get('/app/recurring-costs?tab=history')->assertOk()->assertSee('Gaji bulanan');
        $this->get('/app/recurring-costs')->assertOk()->assertDontSee('Pendapatan bisnis');
    }
    public function test_form_has_income_expense_custom_cadence_and_exact_large_decimal_payload(): void
    {
        $this->signed()->get('/app/recurring-costs/create')->assertOk()->assertSee('value="income"',false)->assertSee('value="expense"',false)->assertSee('name="interval_every"',false)->assertSee('Ringkasan aturan');
        $this->post('/app/recurring-costs',['name'=>'Pemasukan bisnis','type'=>'income','amount'=>'9.999.999.999.999,99','category_id'=>'1','interval'=>'monthly','interval_every'=>'6','next_due_date'=>'2028-02-29'])->assertRedirect(route('recurring.show',71));
        Http::assertSent(fn($r)=>$r->method()==='POST' && str_ends_with($r->url(),'/recurring-costs') && $r['amount']==='9999999999999.99' && $r['type']==='income' && $r['interval_every']===6 && $r['execution_mode']==='automatic' && $r['next_due_date']==='2028-02-29');
    }
    public function test_preview_preserves_owned_rule_reference_for_month_end_anchor(): void
    {
        $this->signed()->postJson('/app/recurring-costs/preview',['rule_id'=>71,'name'=>'Pendapatan bisnis','type'=>'income','amount'=>'6.000.000,01','category_id'=>1,'interval'=>'monthly','interval_every'=>2,'next_due_date'=>'2026-12-31'])->assertOk()->assertJsonPath('data.1.due_date','2027-02-28');
        Http::assertSent(fn($r)=>str_ends_with($r->url(),'/recurring-costs/preview') && $r['rule_id']===71 && $r['amount']==='6000000.01');
    }
}
