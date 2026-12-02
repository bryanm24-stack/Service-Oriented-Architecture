<?php

namespace Tests\Feature;

use Illuminate\Http\Client\Factory;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

final class AutomaticPaymentCategoryTest extends TestCase
{
    private string $order = 'SOA-00000000-0000-4000-8000-000000000030';

    private function overrideApi(string $path, array $data, int $status): void
    {
        Http::swap(new Factory);
        Http::preventStrayRequests();
        Http::fake([
            '*/auth/me' => Http::response(['user' => ['id' => 2, 'role' => 'user', 'name' => 'Pembeli']]),
            $path => Http::response($data, $status),
        ]);
    }

    private function signed(): static
    {
        return $this->withSession(['soa' => ['user' => ['id' => 2, 'role' => 'user', 'name' => 'Pembeli'], 'access_token' => 'test-token', 'refresh_token' => 'test-refresh']]);
    }

    private function fake(string $status = 'pending'): void
    {
        Http::swap(new Factory);
        Http::preventStrayRequests();
        $purchase = ['order_id' => $this->order, 'status' => $status, 'payment_environment' => 'sandbox', 'bundle_name_snapshot' => 'DEMO', 'price_idr_snapshot' => '15000.00', 'token_quota_snapshot' => 1000, 'token_bundle_id' => 1, 'bundle' => ['is_active' => false]];
        Http::fake([
            '*/auth/me' => Http::response(['user' => ['id' => 2, 'name' => 'Pembeli', 'role' => 'user']]),
            '*/categories*' => Http::response(['data' => [['id' => 1, 'name' => 'Makanan', 'user_id' => null], ['id' => 2, 'name' => 'Langganan <script>x</script>', 'user_id' => 2]]]),
            '*/token-purchases/'.$this->order.'/sync' => Http::response(['data' => ['purchase' => $purchase, 'provider_found' => true]]),
            '*/token-purchases/'.$this->order => Http::response(['data' => $purchase]),
            '*/token-purchases*' => Http::response(['data' => [$purchase], 'meta' => ['total' => 1]]),
        ]);
    }

    public function test_normal_user_sees_personal_category_form_and_escaped_category_names(): void
    {
        $this->fake();
        $this->signed()->get('/kategori')->assertOk()->assertSee('Tambah kategori sendiri')->assertSee('Kategori pribadi')
            ->assertSee('Kategori bawaan / bersama')->assertDontSee('<script>x</script>', false);
    }

    public function test_category_form_forces_personal_scope_and_never_accepts_client_owner(): void
    {
        $this->fake();
        $this->signed()->post('/kategori', ['name' => 'Gaji sampingan'])->assertRedirect('/kategori')->assertSessionHas('success');
        Http::assertSent(fn ($request) => $request->method() === 'POST' && str_ends_with($request->url(), '/categories') && $request['scope'] === 'personal' && ! isset($request['user_id']));
        $this->postJson('/kategori', ['name' => 'Forged', 'user_id' => 99])->assertUnprocessable()->assertJsonValidationErrors('user_id');
        $this->postJson('/kategori', ['name' => 'Forged', 'scope' => 'shared'])->assertUnprocessable()->assertJsonValidationErrors('scope');
    }

    public function test_quick_add_returns_category_json_for_existing_transaction_form(): void
    {
        $this->fake();
        $this->overrideApi('*/categories', ['data' => ['id' => 3, 'name' => 'Baru', 'user_id' => 2]], 201);
        $this->signed()->postJson('/kategori', ['name' => 'Baru'])->assertCreated()->assertJsonPath('data.id', 3);
    }

    public function test_duplicate_and_empty_category_return_validation_errors(): void
    {
        $this->fake();
        $this->overrideApi('*/categories', ['msg' => 'Nama kategori ini sudah tersedia'], 409);
        $this->signed()->postJson('/kategori', ['name' => 'Sama'])->assertUnprocessable();
        $this->postJson('/kategori', ['name' => ''])->assertUnprocessable()->assertJsonValidationErrors('name');
    }

    public function test_transaction_and_recurring_forms_offer_quick_add_without_nested_form(): void
    {
        $this->fake();
        foreach (['/app/transactions/create', '/app/recurring-costs/create'] as $path) {
            $this->signed()->get($path)->assertOk()->assertSee('data-open-category-dialog', false)->assertSee('data-category-quick-form', false)->assertSee('· Pribadi');
        }
    }

    public function test_pending_order_has_automatic_check_and_paid_order_stops_polling(): void
    {
        $this->fake();
        $this->signed()->get('/app/token-purchases/'.$this->order)->assertOk()->assertSee('data-payment-watch', false)->assertSee('Pemeriksaan pembayaran otomatis');
        $this->fake('paid');
        $this->signed()->get('/app/token-purchases/'.$this->order)->assertOk()->assertDontSee('data-payment-watch ', false)->assertSee('Pembayaran terverifikasi');
    }

    public function test_automatic_status_uses_backend_result_instead_of_client_status(): void
    {
        $this->fake();
        $this->signed()->postJson('/app/token-purchases/'.$this->order.'/status', ['status' => 'paid', 'token_quota' => 999999])->assertOk()->assertJsonPath('data.status', 'pending')->assertJsonPath('data.order_id', $this->order);
        Http::assertSent(fn ($request) => $request->method() === 'POST' && str_ends_with($request->url(), '/sync') && $request->body() === '{}');
        $this->fake('paid');
        $this->signed()->postJson('/app/token-purchases/'.$this->order.'/status')->assertOk()->assertJsonPath('data.status', 'paid');
    }

    public function test_history_updates_are_read_only_and_order_access_denial_is_preserved(): void
    {
        $this->fake();
        $this->signed()->getJson('/app/token-purchases/updates?page=2')->assertOk()->assertJsonPath('data.0.status', 'pending');
        Http::assertSent(fn ($request) => str_contains($request->url(), '/token-purchases?') && $request['offset'] === 12);
        Http::assertNotSent(fn ($request) => $request->method() !== 'GET');
        $this->overrideApi('*/token-purchases/'.$this->order.'/sync', ['msg' => 'Order tidak ditemukan'], 404);
        $this->postJson('/app/token-purchases/'.$this->order.'/status')->assertNotFound();
    }
}
