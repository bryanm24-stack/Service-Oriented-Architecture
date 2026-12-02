<?php

namespace Tests\Feature;

use Illuminate\Http\Client\Factory;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

final class PersonalPlanningTest extends TestCase
{
    private function signed(array $extra): static
    {
        Http::swap(new Factory);
        Http::preventStrayRequests();
        Http::fake(['*/auth/me' => Http::response(['user' => ['id'=>7,'name'=>'Demo','role'=>'user']]), ...$extra]);
        return $this->withSession(['soa'=>['user'=>['id'=>7,'name'=>'Demo','role'=>'user'],'access_token'=>'unit-token','refresh_token'=>'unit-refresh']]);
    }

    public function test_rekening_and_target_show_manual_balance_and_monthly_amount(): void
    {
        $goal=['id'=>9,'name'=>'Rumah','amount_target'=>'12000000.00','amount_saved'=>'3000000.00','target_month'=>'2027-05',
            'status'=>'active','monthly_required'=>'1500000.00','months_remaining'=>6,'remaining'=>'9000000.00'];
        $this->signed(['*/planning'=>Http::response(['data'=>['account'=>['name'=>'Kas','opening_balance'=>'1000.00','current_balance'=>'-111.09'],'goals'=>[$goal]]])])
            ->get('/app/rencana')->assertOk()->assertSee('−Rp111,09')->assertSee('Rp1.500.000 / bulan')->assertSee('/app/rencana/target/9',false);
        $this->get('/app/rencana/target/baru')->assertOk()->assertSee('Total dana');
    }

    public function test_forms_send_only_the_authorized_values_and_preserve_errors(): void
    {
        $v=['name'=>'Rumah','amount_saved'=>'30.00','amount_target'=>'99.50','target_month'=>'2030-10'];
        $this->signed(['*/savings-goals'=>Http::response(['data'=>['id'=>8]],201),'*/manual-account'=>Http::response(null,204)])
            ->post('/app/rencana/target',$v+['user_id'=>999])->assertRedirect('/app/rencana');
        Http::assertSent(fn($r)=>$r->method()==='POST' && $r->data()===$v || $r->method()==='POST' && $r['amount_target']==='99.50' && !isset($r['user_id']));
        $this->put('/app/rencana/rekening',['opening_balance'=>'100000','name'=>'Tabungan'])->assertRedirect('/app/rencana');
        $this->post('/app/rencana/target',[...$v,'amount_target'=>'0'])->assertSessionHasErrors('amount_target');
    }

    public function test_manage_only_a_private_category_and_keep_conflicts_visible(): void
    {
        $this->signed(['*/categories/4'=>fn($r)=>$r->method()==='GET'
            ? Http::response(['data'=>['id'=>4,'name'=>'Rumah','user_id'=>7]]) : ($r->method()==='DELETE' ? Http::response(['msg'=>'Kategori masih digunakan'],409) : Http::response(['data'=>[]]))])
            ->get('/kategori/4/ubah')->assertOk()->assertSee('Hapus kategori');
        $this->patch('/kategori/4',['name'=>'Rumah baru'])->assertRedirect('/kategori');
        Http::assertSent(fn($r)=>$r->method()==='PATCH' && $r->data()===['name'=>'Rumah baru']);
        $this->delete('/kategori/4')->assertSessionHasErrors('_api');
        $this->signed(['*/categories/4'=>Http::response(['data'=>['id'=>4,'name'=>'Umum','user_id'=>null]])])
            ->delete('/kategori/4')->assertNotFound();
        Http::assertNotSent(fn($r)=>$r->method()==='DELETE');
    }
}
