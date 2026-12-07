<?php

namespace App\Services;

use App\Exceptions\ApiUnavailable;

final class FinanceApi
{
    public function __construct(private AuthApi $auth) {}

    private function request(string $method, string $path, array $data = []): array
    {
        $response = $this->auth->authorized($method, $path, $data);
        $this->auth->validateResponse($response);
        if ($response->status() === 204) {
            return [];
        }
        $body = $response->json();
        if (! is_array($body)) {
            throw new ApiUnavailable('Respons data tidak valid.');
        }

        return $body;
    }

    public function transactions(array $filters = []): array
    {
        return $this->request('GET', '/transactions', ['user_id' => (int) session('soa.user.id'), ...$filters]);
    }

    public function cashFlow(array $filters = []): array
    {
        return $this->request('GET', '/transactions/summary', ['user_id' => (int) session('soa.user.id'), ...$filters])['data'];
    }

    public function planning(): array { return $this->request('GET', '/planning')['data']; }
    public function saveManualAccount(array $values): void { $this->request('PUT', '/manual-account', $values); }
    public function savingsGoal(int $id): array { return $this->request('GET', '/savings-goals/'.$id)['data']; }
    public function createSavingsGoal(array $values): void { $this->request('POST', '/savings-goals', $values); }
    public function updateSavingsGoal(int $id, array $values): void { $this->request('PUT', '/savings-goals/'.$id, $values); }
    public function deleteSavingsGoal(int $id): void { $this->request('DELETE', '/savings-goals/'.$id); }
    public function renameCategory(int $id, string $name): void { $this->request('PATCH', '/categories/'.$id, ['name' => $name]); }

    public function categories(): array
    {
        return $this->request('GET', '/categories')['data'];
    }

    public function recommendations(array $filters): array
    {
        return $this->request('GET', '/recommendations/free', $filters)['data'];
    }

    public function category(int $id): array
    {
        return $this->request('GET', '/categories/'.$id)['data'];
    }

    public function createCategory(array $values): array
    {
        return $this->request('POST', '/categories', $values)['data'] ?? [];
    }

    public function replaceCategory(int $id, array $values): void
    {
        $this->request('PUT', '/categories/'.$id, $values);
    }

    public function deleteCategory(int $id): void
    {
        $this->request('DELETE', '/categories/'.$id);
    }

    public function expense(int $id, int $userId): array
    {
        return $this->request('GET', '/transactions/'.$id)['data'];
    }

    public function createExpense(int $userId, array $values): void
    {
        $this->request('POST', '/transactions', $values);
    }

    public function updateExpense(int $id, int $userId, array $values): void
    {
        $this->request('PATCH', '/transactions/'.$id, $values);
    }

    public function deleteExpense(int $id, int $userId): void
    {
        $this->request('DELETE', '/transactions/'.$id);
    }

    public function wishes(): array
    {
        return $this->request('GET', '/wishes')['data'];
    }

    public function wish(int $id): array
    {
        return $this->request('GET', '/wishes/'.$id)['data'];
    }

    public function simulateWish(array $values): array
    {
        return $this->request('POST', '/wishes/simulate', $values)['data'];
    }

    public function createWish(array $values): array
    {
        return $this->request('POST', '/wishes', $values)['data'];
    }

    public function updateWish(int $id, array $values): array
    {
        return $this->request('PUT', '/wishes/'.$id, $values)['data'];
    }

    public function deleteWish(int $id): void
    {
        $this->request('DELETE', '/wishes/'.$id);
    }

    private function wishPayment(string $path, array $values, string $key): array
    {
        $response = $this->auth->authorized('POST', $path, $values, ['Idempotency-Key' => $key]);
        $this->auth->validateResponse($response);
        return $response->json('data') ?? [];
    }

    public function payCashWish(int $id, string $actualAmount, string $key): array
    {
        return $this->wishPayment('/wishes/'.$id.'/pay', ['actual_amount' => $actualAmount], $key);
    }

    public function payDownPayment(int $id, string $key): array
    {
        return $this->wishPayment('/wishes/'.$id.'/down-payment/pay', [], $key);
    }

    public function payInstallment(int $id, int $installmentId, string $key): array
    {
        return $this->wishPayment('/wishes/'.$id.'/installments/'.$installmentId.'/pay', [], $key);
    }

    public function budgets(int $userId): array
    {
        return $this->request('GET', '/budgets', ['user_id' => $userId])['data'];
    }

    public function budgetSummary(int $id, int $userId): array
    {
        return $this->request('GET', '/budgets/'.$id.'/summary')['data'];
    }

    public function runRecurring(): array
    {
        return $this->request('POST', '/recurring-costs/run')['data'];
    }

    public function confirmRecurring(int $id, int $occurrence, array $expected): array
    {
        return $this->request('POST', "/recurring-costs/{$id}/occurrences/{$occurrence}/confirm", $expected)['data'];
    }

    public function editOccurrence(int $id, int $occurrence, array $values): void
    {
        $this->request('PATCH', "/recurring-costs/{$id}/occurrences/{$occurrence}", $values);
    }

    public function recurringCosts(array $filters = []): array
    {
        return $this->request('GET', '/recurring-costs', $filters)['data'];
    }

    public function recurringCost(int $id): array
    {
        return $this->request('GET', '/recurring-costs/'.$id)['data'];
    }

    public function recurringPreview(array $values): array
    {
        return $this->request('POST', '/recurring-costs/preview', $values)['data'];
    }

    public function createRecurringCost(array $values): array
    {
        return $this->request('POST', '/recurring-costs', $values)['data'];
    }

    public function updateRecurringCost(int $id, array $values): array
    {
        return $this->request('PATCH', '/recurring-costs/'.$id, $values)['data'];
    }

    public function setRecurringStatus(int $id, string $status): void
    {
        $this->request('PATCH', '/recurring-costs/'.$id.'/status', ['status' => $status]);
    }

    public function archiveRecurringCost(int $id): void
    {
        $this->request('DELETE', '/recurring-costs/'.$id);
    }

    public function recurringOccurrences(int $id, string $status = 'upcoming'): array
    {
        return $this->request('GET', '/recurring-costs/'.$id.'/occurrences', ['status' => $status])['data'];
    }
}
