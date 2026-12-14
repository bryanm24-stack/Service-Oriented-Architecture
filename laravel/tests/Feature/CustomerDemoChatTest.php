<?php
namespace Tests\Feature;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;
final class CustomerDemoChatTest extends TestCase
{
    private function chats(): array
    {
        $id='00000000-0000-4000-8000-000000000001';
        return [['id'=>$id,'title'=>'Contoh tabungan','period'=>'2026-12','is_demo'=>true,'updated_at'=>'2026-12-14T01:00:00Z','messages'=>[['question'=>'Bagaimana menabung?','answer'=>'Contoh simulasi <script>alert(1)</script>','status'=>'completed','created_at'=>'2026-12-14T01:00:00Z','usage'=>['actual_tokens'=>600]]]]];
    }
    private function loginResponse(array $user, ?array $chats=null)
    {
        return Http::response(['accessToken'=>'access-new','user'=>$user,...($chats!==null?['demo_chats'=>$chats]:[])],200,['Set-Cookie'=>'refreshToken='.str_repeat('a',96).'; Path=/api/v1/auth; HttpOnly']);
    }
    public function test_customer_login_shows_demo_chat_and_escapes_its_answer(): void
    {
        $user=['id'=>5,'name'=>'Customer Demo Baru','role'=>'user'];$chats=$this->chats();
        Http::preventStrayRequests();Http::fake(['*/auth/login'=>$this->loginResponse($user,$chats),'*/auth/me'=>Http::response(['user'=>$user]),'*/token-wallet'=>Http::response(['data'=>['available_tokens'=>'46610','reserved_tokens'=>'0']])]);
        $this->post('/login',['email'=>'customer.demo@example.com','password'=>'12345678'])->assertRedirect();
        $this->get('/app/ai-analysis?chat='.$chats[0]['id'])->assertOk()->assertSee('Contoh percakapan simulasi')->assertSee('Contoh tabungan')->assertSee('&lt;script&gt;',false)->assertDontSee('<script>alert(1)</script>',false);
        Http::assertNotSent(fn($r)=>str_contains($r->url(),'/ai/analyze'));
    }
    public function test_a_different_customer_does_not_inherit_previous_owner_chats(): void
    {
        $this->withSession(['soa'=>['user'=>['id'=>5],'ai_chats'=>[$this->chats()[0]['id']=>$this->chats()[0]]]]);
        Http::fake(['*/auth/login'=>$this->loginResponse(['id'=>6,'name'=>'Other user','role'=>'user'])]);
        $this->post('/login',['email'=>'other@example.com','password'=>'87654321'])->assertRedirect()->assertSessionMissing('soa.ai_chats');
    }
    public function test_refresh_keeps_only_the_same_owner_chat_state(): void
    {
        $chats=$this->chats();$this->withSession(['soa'=>['access_token'=>'expired','refresh_token'=>'refresh-old','user'=>['id'=>5],'ai_chats'=>[$chats[0]['id']=>$chats[0]],'ai_api_key'=>'server-key-only']]);
        Http::fake(['*/auth/refresh'=>$this->loginResponse(['id'=>5,'name'=>'Customer','role'=>'user'])]);
        app(\App\Services\AuthApi::class)->refresh();
        $this->assertSame('Contoh tabungan',session('soa.ai_chats.'.$chats[0]['id'].'.title'));
        $this->assertSame('server-key-only',session('soa.ai_api_key'));
        $this->assertSame('access-new',session('soa.access_token'));
    }
}
