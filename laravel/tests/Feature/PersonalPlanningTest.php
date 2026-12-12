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
