<?php

namespace App\Http\Controllers;

use App\Services\AuthApi;
use Illuminate\Http\Request;
use Illuminate\Pagination\LengthAwarePaginator;

final class AdminUserController extends Controller
{
    public function index(Request $request, AuthApi $api)
    {
        $values = $request->validate([
            'search' => ['nullable', 'string', 'max:255'],
            'status' => ['nullable', 'in:all,active,banned'],
            'page' => ['nullable', 'integer', 'min:1', 'max:100000'],
        ]);
        $page = (int) ($values['page'] ?? 1);
        $filters = ['search' => $values['search'] ?? '', 'status' => $values['status'] ?? 'all'];
        $response = $api->authorized('GET', '/admin/users', [
            ...$filters, 'limit' => 15, 'offset' => ($page - 1) * 15,
        ]);
        $api->validateResponse($response);
        $users = new LengthAwarePaginator($response->json('data'), $response->json('meta.total'), 15, $page, [
            'path' => route('admin.users.index'), 'query' => $filters,
        ]);

        return view('admin.users', compact('users', 'filters'));
    }

    public function ban(Request $request, int $id, AuthApi $api)
    {
        $request->validate(['banned' => ['required', 'boolean']]);
        $banned = $request->boolean('banned');
        $response = $api->authorized('PATCH', "/admin/users/{$id}/ban", ['banned' => $banned]);
        $api->validateResponse($response);

        return back()->with('success', $banned
            ? 'Akun diblokir dan semua sesi diakhiri.'
            : 'Blokir dicabut. Pengguna dapat masuk kembali.');
    }
}
