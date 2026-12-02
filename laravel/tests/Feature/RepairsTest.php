<?php

namespace Tests\Feature;

use Illuminate\Http\Client\Factory;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

final class RepairsTest extends TestCase
{
    private function signed(int $id = 2): static
    {
        return $this->withSession(['soa' => ['access_token' => 'buyer-'.$id, 'refresh_token' => 'refresh-'.$id, 'user' => ['id' => $id, 'name' => 'Pembeli '.$id, 'role' => 'user']]]);
    }

    private function wish(string $status = 'planned'): array
    {
        return [
            'id_wish' => 7, 'name' => 'Laptop <script>alert(1)</script>', 'price' => '1000.00',
            'createdAt' => '2026-12-01T05:00:00Z', 'payment_method' => 'installment',
            'down_payment' => '200.00', 'interest_rate' => '0.00', 'interest_total' => '0.00',
            'tenor_months' => 2, 'installment_amount' => '400.00', 'status' => $status,
            'installment_schedules' => [
                ['id_installment' => 10, 'period_number' => 1, 'due_date' => '2027-01-01', 'amount_snapshot' => '400.00', 'status' => 'paid', 'transaction_id' => 21],
                ['id_installment' => 11, 'period_number' => 2, 'due_date' => '2027-02-01', 'amount_snapshot' => '400.00', 'status' => $status === 'paid' ? 'paid' : 'planned', 'transaction_id' => $status === 'paid' ? 22 : null],
            ],
            'payments' => $status === 'paid' ? [
                ['payment_type' => 'installment', 'amount' => '400.00'], ['payment_type' => 'installment', 'amount' => '400.00'], ['payment_type' => 'down_payment', 'amount' => '200.00'],
            ] : [['payment_type' => 'installment', 'amount' => '400.00']],
        ];
    }

    private function fakeApi(array $wish = []): void
    {
        $wish = $wish ?: $this->wish();
        Http::swap(new Factory);
        Http::preventStrayRequests();
        Http::fake([
            '*/auth/me' => Http::response(['user' => ['id' => 2, 'name' => 'Pembeli lain', 'role' => 'user']]),
            '*/token-bundles*' => Http::response(['data' => [['id' => 1, 'name' => 'Paket bersama', 'token_quota' => 1000, 'price_idr' => '15000.00', 'is_active' => true]], 'meta' => ['total' => 1]]),
            '*/token-wallet' => Http::response(['msg' => 'Wallet unavailable'], 503),
            '*/wishes/7*' => Http::response(['data' => $wish]),
            '*/wishes' => Http::response(['data' => [$wish]]),
            '*/recommendations/free*' => Http::response(['data' => [
                'period' => '2026-12', 'label' => 'Surplus proyeksi', 'data_incomplete' => true,
                'income' => '0.00', 'expense' => '0.00', 'unpaid_commitments' => '0.00', 'projected_surplus' => '0.00', 'cards' => [], 'commitments' => [],
            ]]),
        ]);
    }

    public function test_other_user_can_open_catalog_even_when_wallet_service_is_unavailable(): void
    {
        $this->fakeApi();
        $this->signed()->get('/app/token-bundles')->assertOk()->assertSee('Paket bersama')->assertSee('Rp15.000')->assertSee('Beli paket')->assertDontSee('Kelola paket');
        Http::assertNotSent(fn ($request) => str_contains($request->url(), '/token-wallet') || str_contains($request->url(), '/ai/'));
    }

    public function test_tips_serialize_checked_and_unchecked_values_as_explicit_boolean_text(): void
    {
        foreach ([false, true] as $checked) {
            $this->fakeApi();
            $suffix = $checked ? '&income_confirmed=1&commitments_confirmed=1' : '';
            $this->signed()->get('/app/tips?period=2026-12'.$suffix)->assertOk()->assertSee('Tips keuangan');
            Http::assertSent(fn ($request) => str_contains($request->url(), '/recommendations/free')
                && $request['income_confirmed'] === ($checked ? 'true' : 'false')
                && $request['commitments_confirmed'] === ($checked ? 'true' : 'false'));
            Http::assertNotSent(fn ($request) => str_contains($request->url(), '/bank/'));
        }
    }

    public function test_card_list_is_compact_and_links_to_detail_without_payment_forms(): void
    {
        $this->fakeApi();
        $this->signed()->get('/app/wishes')->assertOk()->assertSee('wish-card')->assertSee('/app/wishes/7', false)
            ->assertSee('2 bulan')->assertSee('Berjalan')->assertSee('Rp1.000')
            ->assertDontSee('Jadwal pembayaran')->assertDontSee('name="idempotency_key"', false)
            ->assertDontSee('<script>alert(1)</script>', false)->assertSee('&lt;script&gt;alert(1)&lt;/script&gt;', false)
            ->assertDontSee('Bank &amp; mutasi', false)->assertDontSee('href="http://localhost/aplikasi"', false);
    }

    public function test_detail_has_all_installments_and_only_unpaid_rows_offer_payment(): void
    {
        $this->fakeApi();
        $this->signed()->get('/app/wishes/7')->assertOk()->assertSee('Cicilan 1')->assertSee('Cicilan 2')
            ->assertSee('Transaksi #21')->assertSee('Catat DP dibayar')->assertSee('Rp600')
            ->assertSee('/app/wishes/7/installments/11/pay', false)->assertDontSee('/app/wishes/7/installments/10/pay', false);
    }

    public function test_record_payment_returns_to_same_detail_and_sends_idempotency_key(): void
    {
        $this->fakeApi();
        $key = '00000000-0000-4000-8000-000000000001';
        $this->signed()->post('/app/wishes/7/installments/11/pay', ['idempotency_key' => $key])->assertRedirect('/app/wishes/7');
        Http::assertSent(fn ($request) => $request->method() === 'POST' && str_ends_with($request->url(), '/wishes/7/installments/11/pay') && $request->hasHeader('Idempotency-Key', $key));
        $this->post('/app/wishes/7/down-payment/pay', ['idempotency_key' => $key])->assertRedirect('/app/wishes/7');
    }

    public function test_paid_detail_shows_settled_state_and_no_payment_buttons(): void
    {
        $this->fakeApi($this->wish('paid'));
        $this->signed()->get('/app/wishes/7')->assertOk()->assertSee('Lunas')->assertSee('Rp0')
            ->assertSee('Seluruh pembayaran telah dicatat')->assertDontSee('Catat sudah dibayar')->assertDontSee('Catat DP dibayar');
    }

    public function test_bank_routes_are_retired_without_calling_old_bank_api(): void
    {
        $this->fakeApi();
        $this->signed()->get('/app/bank')->assertStatus(410)->assertSee('Catat pengeluaran')->assertSee('Catat pemasukan');
        $this->post('/app/bank/connections', ['label' => 'Old request'])->assertStatus(410);
        Http::assertNotSent(fn ($request) => str_contains($request->url(), '/bank/'));
    }

    public function test_wish_detail_preserves_upstream_owner_denial(): void
    {
        $this->fakeApi();
        Http::fake(['*/wishes/99' => Http::response(['msg' => 'Wish tidak ditemukan'], 404)]);
        $this->signed()->get('/app/wishes/99')->assertNotFound();
    }
}
