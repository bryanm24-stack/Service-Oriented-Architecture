<?php
namespace Tests\Feature;
use Illuminate\Support\Facades\Http;
use Illuminate\Http\Client\Factory;
use Tests\TestCase;

final class ProfileSettingsTest extends TestCase
{
    private function signed(string $theme='dark'): static
    {
        Http::swap(new Factory);Http::preventStrayRequests();
        Http::fake([
            '*/auth/me'=>Http::response(['user'=>['id'=>8,'name'=>'Kenneth Demo','email'=>'kenneth.soa.demo@example.com','role'=>'user','theme'=>$theme]]),
            '*/auth/profile'=>Http::response(['user'=>['id'=>8,'name'=>'Kenneth Updated','email'=>'kenneth.soa.demo@example.com','role'=>'user','theme'=>'light']]),
            '*/auth/password'=>Http::response(null,204),
        ]);
        return $this->withSession(['soa'=>['access_token'=>'private-token','refresh_token'=>'private-refresh','user'=>['id'=>8,'name'=>'Kenneth Demo','role'=>'user']]]);
    }
    public function test_settings_show_private_profile_appearance_and_password_without_removed_navigation(): void
    {
        $this->signed()->get('/app/profile')->assertOk()->assertSee('Pengaturan akun')->assertSee('kenneth.soa.demo@example.com')->assertSee('data-theme="dark"',false)->assertSee('autocomplete="current-password"',false)->assertSee('autocomplete="new-password"',false)->assertSee('Ikuti perangkat')->assertDontSee('Rekening &amp; target',false)->assertDontSee('Tips keuangan')->assertDontSee('href="http://localhost/anggaran"',false);
    }
    public function test_profile_update_sends_only_name_theme_and_updates_local_session(): void
    {
        $this->signed()->patch('/app/profile',['name'=>'Kenneth Updated','theme'=>'light','role'=>'admin','user_id'=>999])->assertRedirect(route('profile.edit'))->assertSessionHas('soa.user.name','Kenneth Updated')->assertSessionHas('soa.user.theme','light')->assertCookie('soa_appearance','light');
        Http::assertSent(fn($r)=>$r->method()==='PATCH' && str_ends_with($r->url(),'/auth/profile') && $r->data()===['name'=>'Kenneth Updated','theme'=>'light']);
    }
    public function test_invalid_profile_does_not_mutate_api(): void
    {
        $this->signed()->patch('/app/profile',['name'=>'','theme'=>'purple'])->assertSessionHasErrors(['name','theme']);
        Http::assertNotSent(fn($r)=>$r->method()==='PATCH');
    }
    public function test_password_change_clears_local_session_and_redirects_to_login(): void
    {
        $this->signed()->patch('/app/profile/password',['current_password'=>'Old-password!','new_password'=>'New-password!','new_password_confirmation'=>'New-password!'])->assertRedirect(route('login'))->assertSessionMissing('soa')->assertSessionHas('success');
        Http::assertSent(fn($r)=>$r->method()==='PATCH' && str_ends_with($r->url(),'/auth/password') && $r['current_password']==='Old-password!' && $r['new_password']==='New-password!');
    }
    public function test_wrong_current_password_keeps_session_and_never_flashes_passwords(): void
    {
        $this->signed();Http::fake(['*/auth/password'=>Http::response(['msg'=>'Password saat ini tidak sesuai.','errors'=>[['field'=>'current_password','message'=>'Password saat ini tidak sesuai.']]],400)]);
        // Replace overlapping HTTP fakes so the failing upstream response is authoritative.
        Http::swap(new Factory);Http::preventStrayRequests();
        Http::fake(['*/auth/me'=>Http::response(['user'=>['id'=>8,'name'=>'Kenneth','email'=>'kenneth@example.com','theme'=>'dark']]),'*/auth/password'=>Http::response(['errors'=>[['field'=>'current_password','message'=>'Password saat ini tidak sesuai.']]],400)]);
        $this->from('/app/profile')->patch('/app/profile/password',['current_password'=>'Wrong-secret!','new_password'=>'New-secret!','new_password_confirmation'=>'New-secret!'])->assertRedirect('/app/profile')->assertSessionHasErrors('current_password')->assertSessionHas('soa.access_token')->assertSessionMissing('_old_input.current_password')->assertSessionMissing('_old_input.new_password')->assertSessionMissing('_old_input.new_password_confirmation');
    }
    public function test_removed_pages_return_gone_without_invoking_financial_services(): void
    {
        $this->signed();
        foreach(['/app/tips','/anggaran','/anggaran/1','/app/rencana','/app/rencana/target/baru']as $url)$this->get($url)->assertStatus(410)->assertSee('Fitur ini telah dihapus');
        Http::assertNotSent(fn($r)=>str_contains($r->url(),'/recommendations')||str_contains($r->url(),'/budgets')||str_contains($r->url(),'/planning'));
    }
    public function test_profile_and_password_routes_require_login(): void
    {
        $this->get('/app/profile')->assertRedirect(route('login'));
        $this->patch('/app/profile/password',[])->assertRedirect(route('login'));
    }
}
