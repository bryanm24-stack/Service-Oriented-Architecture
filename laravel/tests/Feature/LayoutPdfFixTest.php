<?php
namespace Tests\Feature;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;
final class LayoutPdfFixTest extends TestCase
{
    private function api(): void
    {
        $user=['id'=>2,'name'=>'Customer','role'=>'user','theme'=>'dark'];
        $this->withSession(['soa'=>['access_token'=>'private-owner-token','refresh_token'=>'refresh','user'=>$user]]);
        Http::preventStrayRequests();
        Http::fake([
            '*/auth/me'=>Http::response(['user'=>$user]),
            '*/transactions/summary*'=>Http::response(['data'=>['income'=>'1000.00','expense'=>'250.00','difference'=>'750.00','total_transactions'=>1]]),
            '*/transactions*'=>Http::response(['data'=>[],'meta'=>['total'=>0,'limit'=>10,'offset'=>0]]),
            '*/categories'=>Http::response(['data'=>[]]),
            '*/reports/expenses/pdf*'=>Http::response('%PDF-1.7 local-test',200,['Content-Type'=>'application/pdf']),
            '*/token-wallet'=>Http::response(['data'=>['available_tokens'=>'46610','reserved_tokens'=>'0']]),
        ]);
    }
    public function test_recap_link_opens_pdf_route_and_preserves_date_range(): void
    {
        $this->api();$response=$this->get('/app/transactions?start_date=2026-11-01&end_date=2026-12-15&sort=asc')->assertOk();
        preg_match('/<a[^>]+data-expense-pdf[^>]+href="([^"]+)"/',$response->getContent(),$match);
        $this->assertNotEmpty($match);$url=html_entity_decode($match[1],ENT_QUOTES);
        $this->assertSame('/app/reports/expenses.pdf',parse_url($url,PHP_URL_PATH));
        parse_str(parse_url($url,PHP_URL_QUERY),$query);$this->assertSame('2026-11-01',$query['start_date']);$this->assertSame('2026-12-15',$query['end_date']);
        $this->get($url)->assertOk()->assertHeader('Content-Type','application/pdf')->assertSee('%PDF-1.7');
        Http::assertSent(fn($r)=>str_contains($r->url(),'/reports/expenses/pdf')&&$r['startDate']==='2026-11-01'&&$r['endDate']==='2026-12-15'&&$r['sort']==='asc'&&$r->hasHeader('Authorization','Bearer private-owner-token'));
    }
    public function test_dashboard_pdf_handles_leap_month_and_toolbar_has_shared_action_row(): void
    {
        $this->api();$this->get('/app/dashboard?period=2024-02')->assertOk()->assertSee('dashboard-period-toolbar')->assertSee('period-actions')->assertSee('target="_blank"',false);
        $this->get('/app/reports/expenses.pdf?period=2024-02')->assertOk()->assertHeader('Content-Type','application/pdf');
        Http::assertSent(fn($r)=>str_contains($r->url(),'/reports/expenses/pdf')&&$r['startDate']==='2024-02-01'&&$r['endDate']==='2024-02-29');
    }
    public function test_chat_delete_action_has_visible_icon_accessible_name_and_owner_local_behavior(): void
    {
        $this->api();$id='00000000-0000-4000-8000-000000000001';
        $this->withSession(['soa.ai_chats'=>[$id=>['id'=>$id,'title'=>'Contoh chat','period'=>'2026-12','messages'=>[],'updated_at'=>'2026-12-15T00:00:00Z']]]);
        $response=$this->get('/app/ai-analysis')->assertOk()->assertSee('aria-label="Hapus percakapan Contoh chat"',false);
        $this->assertMatchesRegularExpression('/class="ai-delete-chat"[\s\S]*?<svg[^>]+class="icon"/',$response->getContent());
        $this->delete('/app/ai-analysis/'.$id)->assertRedirect('/app/ai-analysis');$this->assertArrayNotHasKey($id,session('soa.ai_chats'));
    }
}
