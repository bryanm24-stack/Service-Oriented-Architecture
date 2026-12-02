<?php

namespace Tests\Feature;

use Illuminate\Http\Client\Factory;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

final class PaymentAuditTest extends TestCase
{
    private string $order = 'SOA-00000000-0000-4000-8000-000000000020';

    private function purchase(string $status, string $environment = 'sandbox'): array
    {
        return ['order_id' => $this->order, 'status' => $status, 'payment_environment' => $environment, 'bundle_name_snapshot' => 'DEMO Audit', 'price_idr_snapshot' => '15000.00', 'token_quota_snapshot' => 1000, 'token_bundle_id' => 1, 'bundle' => ['is_active' => false, 'deletedAt' => null]];
    }

    private function fake(string $status = 'pending', ?string $redirect = null, string $environment = 'sandbox', bool $found = true): void
    {
        Http::swap(new Factory);
        Http::preventStrayRequests();
        $purchase = $this->purchase($status, $environment);
        Http::fake([
            '*/auth/me' => Http::response(['user' => ['id' => 2, 'role' => 'user', 'name' => 'Buyer']]),
            '*/token-purchases/'.$this->order.'/sync' => Http::response(['data' => ['purchase' => $purchase, 'provider_found' => $found]]),
            '*/token-purchases/'.$this->order.'/checkout' => Http::response(['data' => ['purchase' => $purchase, 'available' => $status === 'pending', 'checkout' => $redirect ? ['redirect_url' => $redirect] : null]]),
            '*/token-purchases/'.$this->order => Http::response(['data' => $purchase]),
            '*/token-purchases*' => Http::response(['data' => [$purchase], 'meta' => ['total' => 1]]),
        ]);
        session()->forget(['success', 'notice', 'warning', 'error']);
    }

    private function signed(): static
    {
        return $this->withSession(['soa' => ['user' => ['id' => 2, 'role' => 'user'], 'access_token' => 'test-access', 'refresh_token' => 'test-refresh']]);
    }

    public function test_query_manipulation_and_reload_do_not_mark_pending_order_paid_or_create_purchase(): void
    {
        $this->fake();
        for ($i = 0; $i < 2; $i++) {
            $this->signed()->get('/app/token-purchases/'.$this->order.'?transaction_status=settlement&status_code=200&gross_amount=0')
                ->assertOk()->assertSee('Pending')->assertSee('Rp15.000')->assertSee('1.000')->assertDontSee('Kuota sudah dikreditkan satu kali.');
        }
        Http::assertNotSent(fn ($request) => $request->method() !== 'GET');
    }

    public function test_only_verified_paid_status_produces_payment_success_notice(): void
    {
        foreach (['pending' => 'notice', 'cancelled' => 'notice', 'expired' => 'notice', 'failed' => 'notice', 'needs_review' => 'warning', 'paid' => 'success'] as $status => $tone) {
            $this->fake($status);
            $response = $this->signed()->post('/app/token-purchases/'.$this->order.'/sync')->assertRedirect(route('token-purchases.show', $this->order))->assertSessionHas($tone);
            if ($status !== 'paid') $response->assertSessionMissing('success');
        }
        $this->fake('paid', null, 'sandbox', false);
        $this->signed()->post('/app/token-purchases/'.$this->order.'/sync')->assertSessionHas('notice')->assertSessionMissing('success');
    }

    public function test_manipulated_redirect_is_blocked_including_http_credentials_port_and_wrong_environment(): void
    {
        foreach (["https://app.sandbox.midtrans.com/snap/a\r\nInjected: x", 'http://app.sandbox.midtrans.com/snap/a', 'javascript:alert(1)', 'https://evil.example/snap/a', 'https://user@app.sandbox.midtrans.com/snap/a', 'https://app.sandbox.midtrans.com:8443/snap/a', 'https://app.midtrans.com/snap/a', 'https://app.sandbox.midtrans.com/snap/a#x'] as $url) {
            $this->fake('pending', $url);
            $this->signed()->post('/app/token-purchases/'.$this->order.'/checkout')->assertRedirect(route('token-purchases.show', $this->order))->assertSessionHas('error')->assertSessionMissing('success');
        }
        $valid = 'https://app.sandbox.midtrans.com/snap/v4/redirection/test';
        $this->fake('pending', $valid);
        $this->signed()->post('/app/token-purchases/'.$this->order.'/checkout')->assertRedirect($valid)->assertSessionMissing('success');
    }

    public function test_backend_environment_drives_demo_label_and_refund_is_visible_in_history(): void
    {
        $this->fake('needs_review');
        $this->signed()->get('/app/token-purchases/'.$this->order)->assertOk()->assertSee('Pembayaran sandbox Midtrans')->assertSee('Perlu ditinjau')->assertSee('saldo tidak disesuaikan otomatis');
        $this->get('/app/token-purchases?status=needs_review')->assertOk()->assertSee('DEMO Audit');
        Http::assertSent(fn ($request) => str_contains($request->url(), '/token-purchases?') && $request['status'] === 'needs_review');
        $this->fake('pending', null, 'production');
        $this->signed()->get('/app/token-purchases/'.$this->order.'/checkout')->assertOk()->assertSee('mode produksi')->assertDontSee('Pembayaran sandbox Midtrans');
    }

    public function test_cancelled_expired_and_paid_checkout_do_not_show_pay_button(): void
    {
        foreach (['cancelled', 'expired', 'paid', 'needs_review'] as $status) {
            $this->fake($status);
            $this->signed()->get('/app/token-purchases/'.$this->order.'/checkout')->assertOk()->assertDontSee('Lanjutkan pembayaran Sandbox');
        }
    }
}
