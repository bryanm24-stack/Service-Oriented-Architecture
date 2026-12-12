<?php
namespace Tests\Feature;
use App\Support\Money;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

final class Kenneth21FinanceTest extends TestCase
{
    private function fixture(): array
    {
        $e=json_decode(file_get_contents(base_path('../evidence/SOA-20261204-21/actual-mysql.json')),true,flags:JSON_THROW_ON_ERROR);
        $this->assertSame('passed',$e['status']); return $e['snapshot'];
    }
    private function signed(array $s): static
    {
        Http::preventStrayRequests(); $id=$s['transactions']['data'][0]['id_user'];
        Http::fake([
            '*/auth/me'=>Http::response(['user'=>['id'=>$id,'name'=>'Kenneth controlled fixture','role'=>'user']]),
            '*/transactions/summary*'=>Http::response(['data'=>$s['dashboard']]),
            '*/transactions/'.$s['cash']['paid_transaction_id']=>Http::response(['data'=>collect($s['transactions']['data'])->firstWhere('id_transaction',$s['cash']['paid_transaction_id'])]),
            '*/transactions*'=>Http::response($s['transactions']),
            '*/categories'=>Http::response(['data'=>[['id'=>1,'name'=>'Kontrol']]]),
            '*/budgets/*/summary'=>Http::response(['data'=>$s['budget']]),
            '*/recommendations/free*'=>Http::response(['data'=>$s['tips']]),
            '*/wishes/'.$s['cash']['id_wish']=>Http::response(['data'=>$s['cash']]),
            '*/wishes/'.$s['wish']['id_wish']=>Http::response(['data'=>$s['wish']]),
            '*/wishes'=>fn($r)=>$r->method()==='POST'?Http::response(['data'=>['id_wish'=>99]],201):Http::response(['data'=>[$s['cash'],$s['wish']]]),
            '*/recurring-costs*'=>fn($r)=>$r->method()==='POST'?Http::response(['data'=>['id_recurring_cost'=>99]],201):Http::response(['data'=>$s['recurring']]),
        ]);
        return $this->withSession(['soa'=>['access_token'=>'controlled-token','refresh_token'=>'controlled-refresh','user'=>['id'=>$id,'name'=>'Kenneth']]]);
    }
    public function test_database_actual_amounts_are_preserved_in_rendered_financial_pages(): void
    {
        $s=$this->fixture();$this->signed($s);
        foreach(['/app/dashboard?period=2026-12','/app/transactions?period=2026-12'] as $url){
            $r=$this->get($url)->assertOk(); foreach(['1000000.10','385000.18','614999.92'] as $a)$r->assertSee(Money::displayDecimal($a));
        }
        $this->get('/anggaran/'.$s['budget']['budget_id'])->assertOk()->assertSee('Rp385.000,18')->assertSee('Rp114.999,82');
        $this->get('/app/tips?period=2026-12&income_confirmed=1&commitments_confirmed=1')->assertOk()->assertSee('Rp65.000,04')->assertSee('Rp549.999,88')->assertSee('tunggakan sampai akhir periode');
        $this->get('/app/wishes/'.$s['cash']['id_wish'])->assertOk()->assertSee('Rp75.000,05')->assertSee('Lunas')->assertSee('Rp0');
        $this->get('/app/wishes/'.$s['wish']['id_wish'])->assertOk()->assertSee('Rp160.000,07')->assertSee('Rp80.000,01')->assertSee('Rp40.000,01')->assertSee('Berjalan');
        $this->get('/app/recurring-costs')->assertOk()->assertSee('Rp50.000,03')->assertSee('Rp25.000,04')->assertSee('Perlu ditinjau');
        $this->get('/app/recurring-costs?tab=history')->assertOk()->assertSee('Rp50.000,03')->assertSee('Konfirmasi sebelumnya');
    }
    public function test_indonesian_small_and_large_money_reaches_api_as_exact_decimal_strings(): void
    {
        $this->signed($this->fixture());
        foreach(['15.000,50'=>'15000.50','0,02'=>'0.02','9.999.999.999.999,99'=>'9999999999999.99','25.10'=>'25.10'] as $input=>$expected){
            $this->post('/app/transactions',['type'=>'expense','id_category'=>'1','nominal'=>$input,'catatan'=>'K21 input'])->assertRedirect();
            Http::assertSent(fn($r)=>$r->method()==='POST'&&str_ends_with($r->url(),'/transactions')&&$r['nominal']===$expected);
        }
    }
    public function test_wish_and_recurring_forms_keep_exact_values_without_float_conversion(): void
    {
        $this->signed($this->fixture());
        $this->post('/app/wishes',['name'=>'Tenor tahunan','price'=>'240.000,08','down_payment'=>'120.000,07','payment_method'=>'installment','interest_rate'=>'0.00','tenor_type'=>'years','tenor_value'=>'1'])->assertRedirect();
        Http::assertSent(fn($r)=>$r->method()==='POST'&&str_ends_with($r->url(),'/wishes')&&$r['price']==='240000.08'&&$r['down_payment']==='120000.07'&&$r['tenor_years']===1);
        $this->post('/app/recurring-costs',['name'=>'K21 tagihan','type'=>'expense','interval_every'=>'2','amount'=>'25.000,04','category_id'=>'1','interval'=>'monthly','start_date'=>'2024-02-29','next_due_date'=>'2024-02-29'])->assertRedirect();
        Http::assertSent(fn($r)=>$r->method()==='POST'&&str_ends_with($r->url(),'/recurring-costs')&&$r['amount']==='25000.04'&&$r['next_due_date']==='2024-02-29');
        $this->get('/app/wishes/create')->assertOk()->assertSee('15.000,50')->assertSee('inputmode="decimal"',false);
    }
    public function test_large_aggregate_exceeding_single_transaction_precision_renders_without_rounding(): void
    {
        $s=$this->fixture();$s['dashboard']['expense']='10000000385000.17';$s['budget']['total_spent']='10000000385000.17';$s['tips']['expense']='10000000385000.17';
        $this->signed($s);
        foreach(['/app/dashboard?period=2026-12','/anggaran/'.$s['budget']['budget_id'],'/app/tips?period=2026-12'] as $url)
            $this->get($url)->assertOk()->assertSee('Rp10.000.000.385.000,17');
    }
    public function test_payment_transaction_edit_opens_receipt_instead_of_edit_form(): void
    {
        $s=$this->fixture();$id=$s['cash']['paid_transaction_id'];
        $this->signed($s)->get('/app/transactions/'.$id.'/edit')->assertRedirect(route('expenses.receipt',$id))->assertSessionHas('notice');
    }
    public function test_financial_timestamps_render_in_jakarta_and_date_only_keeps_calendar_day(): void
    {
        $s=$this->fixture();$s['transactions']['data'][0]['createdAt']='2026-12-31T17:00:00Z';
        $this->signed($s)->get('/app/transactions?period=2027-01')->assertOk()->assertSee('01 Jan 2027');
        $this->assertSame('2024-02-29',\Carbon\CarbonImmutable::parse('2024-02-29','Asia/Jakarta')->toDateString());
    }
}
