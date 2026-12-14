<?php

namespace App\Http\Controllers;

use App\Services\TokenApi;
use Illuminate\Http\Request;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

final class TokenController extends Controller
{
    public function index(Request $request, TokenApi $api)
    {
        $request->validate(['page' => ['nullable', 'integer', 'min:1', 'max:100000']]);
        $page = (int) $request->query('page', 1);
        $response = $api->bundles(['limit' => 12, 'offset' => ($page - 1) * 12]);
        // Keys live in the server session and survive failed/uncertain submissions.
        $keys = $request->session()->get('token_order_keys', []);
        foreach ($response['data'] as $bundle) {
            $key = $keys[$bundle['id']] ?? (string) Str::uuid();
            unset($keys[$bundle['id']]);
            $keys[$bundle['id']] = $key;
        }
        // Bound session size; a user's most recently visited 120 catalog entries.
        $keys = array_slice($keys, -120, null, true);
        $request->session()->put('token_order_keys', $keys);

        $subscriptionKeys = $request->session()->get('ai_subscription_keys', []);
        foreach ($response['data'] as $bundle) {
            $subscriptionKeys[$bundle['id']] = $subscriptionKeys[$bundle['id']] ?? (string) Str::uuid();
        }
        $subscriptionKeys = array_slice($subscriptionKeys, -120, null, true);
        $request->session()->put('ai_subscription_keys', $subscriptionKeys);

        return view('tokens.index', [
            'bundles' => new LengthAwarePaginator($response['data'], $response['meta']['total'], 12, $page, ['path' => route('tokens.index')]),
            'keys' => $keys,
            'subscriptionKeys' => $subscriptionKeys,
            'subscription' => $api->subscription(),
            'paymentEnvironment' => $response['meta']['payment_environment'] ?? 'unconfigured',
        ]);
    }

    public function store(Request $request, TokenApi $api)
    {
        $values = $request->validate([
            'token_bundle_id' => ['required', 'integer', 'min:1', 'max:2147483647'],
            'idempotency_key' => ['required', 'uuid'],
        ]);
        foreach (array_diff(array_keys($request->all()), ['_token', 'token_bundle_id', 'idempotency_key']) as $field) {
            throw ValidationException::withMessages([$field => 'Harga, kuota, pemilik dan status ditentukan oleh server.']);
        }
        $stored = $request->session()->get('token_order_keys.'.$values['token_bundle_id']);
        abort_unless(is_string($stored) && hash_equals($stored, $values['idempotency_key']), 419, 'Muat ulang katalog paket.');
        $order = $api->createPurchase((int) $values['token_bundle_id'], $values['idempotency_key']);

        // Keep key after success: refresh/back/double-click returns the same order.
        return to_route('token-purchases.show', $order['order_id'])->with('success', 'Order dibuat. Lanjutkan checkout; kuota bertambah setelah pembayaran diverifikasi.');
    }

    public function purchases(Request $request, TokenApi $api)
    {
        $filters = $request->validate([
            'page' => ['nullable', 'integer', 'min:1', 'max:100000'],
            'status' => ['nullable', 'in:pending,paid,failed,cancelled,expired,needs_review'],
        ]);
        $page = (int) ($filters['page'] ?? 1);
        unset($filters['page']);
        $response = $api->purchases(array_filter([...$filters, 'limit' => 12, 'offset' => ($page - 1) * 12], fn ($v) => $v !== null && $v !== ''));

        return view('tokens.purchases', [
            'paymentEnvironment' => $response['data'][0]['payment_environment'] ?? 'unconfigured',
            'purchases' => new LengthAwarePaginator($response['data'], $response['meta']['total'], 12, $page, ['path' => route('token-purchases.index'), 'query' => $request->except('page')]),
        ]);
    }

    public function subscribe(Request $request, TokenApi $api)
    {
        $values = $request->validate([
            'token_bundle_id' => ['required', 'integer', 'min:1', 'max:2147483647'],
            'idempotency_key' => ['required', 'uuid'],
        ]);
        foreach (array_diff(array_keys($request->all()), ['_token', 'token_bundle_id', 'idempotency_key']) as $field) {
            throw ValidationException::withMessages([$field => 'Harga, kuota, pemilik dan status ditentukan oleh server.']);
        }
        $stored = $request->session()->get('ai_subscription_keys.'.$values['token_bundle_id']);
        abort_unless(is_string($stored) && hash_equals($stored, $values['idempotency_key']), 419, 'Muat ulang katalog paket.');
        $result = $api->createSubscription((int) $values['token_bundle_id'], $values['idempotency_key']);
        $request->session()->put('ai_subscription_keys.'.$values['token_bundle_id'], (string) Str::uuid());
        return to_route('token-purchases.show', $result['purchase']['order_id'])
            ->with('success', 'Order bulanan dibuat. Perpanjangan aktif setelah Midtrans mengonfirmasi penautan kartu.');
    }

    public function cancelSubscription(Request $request, TokenApi $api)
    {
        $values = $request->validate(['pending_order_id' => ['sometimes', 'required', 'string', 'regex:/^SOA-[0-9a-f-]{36}$/']]);
        $api->cancelSubscription($values['pending_order_id'] ?? null);
        if (isset($values['pending_order_id'])) {
            return to_route('tokens.index')->with('success', 'Order awal dibatalkan. Anda dapat memilih paket lain.');
        }

        return to_route('tokens.index')
            ->with('success', 'Perpanjangan otomatis dibatalkan. Kuota yang sudah diberikan tetap berlaku sampai akhir periode.');
    }

    public function autoStatus(string $orderId, TokenApi $api)
    {
        $result = $api->syncPayment($orderId);

        return response()->json(['data' => [
            'status' => $result['purchase']['status'],
            'provider_found' => (bool) ($result['provider_found'] ?? false),
            'order_id' => $result['purchase']['order_id'],
        ]])->header('Cache-Control', 'no-store, private');
    }

    public function updates(Request $request, TokenApi $api)
    {
        $filters = $request->validate([
            'page' => ['nullable', 'integer', 'min:1', 'max:100000'],
            'status' => ['nullable', 'in:pending,paid,failed,cancelled,expired,needs_review'],
        ]);
        $page = (int) ($filters['page'] ?? 1);
        unset($filters['page']);
        $response = $api->purchases(array_filter([...$filters, 'limit' => 12, 'offset' => ($page - 1) * 12], fn ($v) => $v !== null && $v !== ''));

        return response()->json(['data' => array_map(fn ($row) => ['order_id' => $row['order_id'], 'status' => $row['status']], $response['data'])])
            ->header('Cache-Control', 'no-store, private');
    }

    public function newOrder(int $id, Request $request)
    {
        $request->session()->put('token_order_keys.'.$id, (string) Str::uuid());

        return redirect()->to(route('tokens.index').'#paket-'.$id);
    }

    public function show(string $orderId, TokenApi $api)
    {
        return view('tokens.show', ['purchase' => $api->purchase($orderId)]);
    }

    public function checkout(string $orderId, TokenApi $api)
    {
        return view('tokens.checkout', ['checkout' => $api->checkout($orderId)]);
    }

    public function startCheckout(string $orderId, TokenApi $api)
    {
        $result = $api->startCheckout($orderId);
        if (($result['purchase']['status'] ?? null) === 'paid') {
            return to_route('token-purchases.show', $orderId)
                ->with('success', 'Pembayaran terverifikasi. Kuota sudah ditambahkan satu kali.');
        }
        if (($result['purchase']['status'] ?? 'pending') !== 'pending') {
            return to_route('token-purchases.show', $orderId)
                ->with(($result['purchase']['status'] ?? '') === 'needs_review' ? 'warning' : 'notice', 'Status pembayaran diperbarui. Periksa detail order.');
        }
        $url = $result['checkout']['redirect_url'] ?? null;
        $parts = is_string($url) ? parse_url($url) : false;
        $environment = $result['purchase']['payment_environment'] ?? null;
        $expectedHost = match ($environment) {
            'sandbox' => 'app.sandbox.midtrans.com',
            'production' => 'app.midtrans.com',
            default => null,
        };
        if (! is_string($url) || ! filter_var($url, FILTER_VALIDATE_URL) ||
            ! is_array($parts) || $expectedHost === null || ($parts['scheme'] ?? '') !== 'https' ||
            ($parts['host'] ?? '') !== $expectedHost || isset($parts['user']) || isset($parts['pass']) || isset($parts['port']) || isset($parts['fragment']) ||
            ! str_starts_with($parts['path'] ?? '', '/snap/')) {
            return to_route('token-purchases.show', $orderId)
                ->with('error', 'Checkout belum siap. Status order tetap menunggu verifikasi.');
        }
        return redirect()->away($url);
    }

    public function syncPayment(string $orderId, TokenApi $api)
    {
        $result = $api->syncPayment($orderId);
        $status = $result['purchase']['status'] ?? 'pending';
        $verified = ! empty($result['provider_found']);
        $message = match (true) {
            ! $verified => 'Status belum tersedia di Midtrans pada environment ini. Status lokal dipertahankan; jangan membayar ulang bila sudah melakukan simulasi.',
            $status === 'paid' => 'Pembayaran terverifikasi. Kuota sudah dikreditkan satu kali.',
            $status === 'needs_review' => 'Pembayaran memerlukan pemeriksaan. Refund, chargeback, atau ketidaksesuaian ledger tidak mengubah saldo otomatis.',
            $status === 'pending' => 'Pembayaran masih menunggu pembayaran atau verifikasi Midtrans. Belum ada kuota baru.',
            $status === 'expired' => 'Pembayaran kedaluwarsa. Tidak ada kredit kuota.',
            $status === 'cancelled' => 'Pembayaran dibatalkan. Tidak ada kredit kuota.',
            default => 'Pembayaran gagal. Tidak ada kredit kuota.',
        };
        $tone = $verified && $status === 'paid' ? 'success' : ($status === 'needs_review' ? 'warning' : 'notice');

        return to_route('token-purchases.show', $orderId)->with($tone, $message);
    }
}
