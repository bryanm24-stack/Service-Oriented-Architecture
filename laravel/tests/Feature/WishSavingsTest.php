<?php
namespace Tests\Feature;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;
final class WishSavingsTest extends TestCase
{
    private function setupApi(string $saved='300.00'): void
    {
        $this->withSession(['soa'=>['access_token'=>'access','refresh_token'=>'refresh','user'=>['id'=>2,'name'=>'User','role'=>'user']]]);
        $wish=['id_wish'=>7,'name'=>'Laptop <script>alert(1)</script>','price'=>'1000.00','payment_method'=>'cash','status'=>'planned','createdAt'=>'2026-12-15T01:00:00Z','down_payment'=>'0.00','interest_total'=>'0.00','saved_amount'=>$saved,'savings_ready'=>(float)$saved>=1000,'installment_schedules'=>[],'payments'=>[],'savings'=>[['id'=>1,'direction'=>'deposit','amount'=>$saved,'createdAt'=>'2026-12-15T01:00:00Z','note'=>'Gaji bulan ini']]];
        Http::preventStrayRequests();
        Http::fake(['*/auth/me'=>Http::response(['user'=>['id'=>2,'name'=>'User','role'=>'user']]),'*/wishes/7'=>Http::response(['data'=>$wish]),'*/wishes/7/savings'=>Http::response(['data'=>['id'=>2]],201),'*/wishes/simulate'=>Http::response(['data'=>['total_payment'=>'1320.00','interest_total'=>'120.00','schedule'=>[]]])]);
    }
    public function test_funding_progress_history_and_escaped_notes_are_visible(): void
    {
        $this->setupApi();$response=$this->get('/app/wishes/7')->assertOk();
        $response->assertSee('Rp300')->assertSee('Rp700')->assertSee('Tambah tabungan')->assertSee('Riwayat tabungan')->assertSee('Gaji bulan ini')->assertSee('Masih perlu');
        $response->assertDontSee('<script>alert(1)</script>',false)->assertSee('&lt;script&gt;',false);
    }
    public function test_fully_funded_wish_offers_confirmation_and_exact_actual_price(): void
    {
        $this->setupApi('1000.00');$this->get('/app/wishes/7')->assertOk()->assertSee('Siap dibeli')->assertSee('Dana cukup')->assertSee('Konfirmasi sudah dibeli')->assertSee('name="actual_amount"',false);
    }
    public function test_deposit_posts_only_allocation_with_key_and_normalized_currency(): void
    {
        $this->setupApi();$key='00000000-0000-4000-8000-000000000001';
        $this->post('/app/wishes/7/savings',['amount'=>'15.000,50','note'=>'Alokasi gaji','direction'=>'deposit','idempotency_key'=>$key])->assertRedirect('/app/wishes/7');
        Http::assertSent(fn($r)=>str_ends_with($r->url(),'/wishes/7/savings')&&$r['amount']==='15000.50'&&$r->hasHeader('Idempotency-Key',$key));
        Http::assertNotSent(fn($r)=>str_contains($r->url(),'/transactions'));
    }
    public function test_preview_passes_method_and_manual_schedule_as_validated_values(): void
    {
        $this->setupApi();
        $this->postJson('/app/wishes/preview',['name'=>'Manual test','price'=>'1.200,00','payment_method'=>'installment','down_payment'=>'0','interest_method'=>'manual','tenor_type'=>'months','tenor_value'=>2,'manual_schedule'=>[['due_date'=>'2027-01-31','principal'=>'600,00','interest'=>'60,00'],['due_date'=>'2027-02-28','principal'=>'600,00','interest'=>'60,00']]])->assertOk()->assertJsonPath('data.total_payment','1320.00');
        Http::assertSent(fn($r)=>str_ends_with($r->url(),'/wishes/simulate')&&$r['interest_method']==='manual'&&$r['manual_schedule'][0]['principal']==='600.00');
    }
}
