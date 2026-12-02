<?php

namespace App\Http\Controllers;

use App\Services\FinanceApi;
use App\Http\Requests\CategoryCatalogRequest;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\View\View;

class CategoryController extends Controller
{
    public function __invoke(FinanceApi $api): View
    {
        return view('categories', ['categories' => $api->categories()]);
    }
    private function personal(int $id, FinanceApi $api): array
    {
        $category = $api->category($id);
        abort_unless(($category['user_id'] ?? null) !== null && (int) $category['user_id'] === (int) session('soa.user.id'), 404);
        return $category;
    }

    public function edit(int $id, FinanceApi $api): View
    {
        return view('categories.edit', ['category' => $this->personal($id, $api)]);
    }

    public function update(int $id, CategoryCatalogRequest $request, FinanceApi $api): RedirectResponse
    {
        $this->personal($id, $api);
        $api->renameCategory($id, $request->validated('name'));
        return to_route('categories.index')->with('success', 'Nama kategori pribadi diperbarui.');
    }

    public function destroy(int $id, FinanceApi $api): RedirectResponse
    {
        $this->personal($id, $api);
        $api->deleteCategory($id);
        return to_route('categories.index')->with('success', 'Kategori pribadi dihapus.');
    }

    public function store(CategoryCatalogRequest $request, FinanceApi $api): RedirectResponse|JsonResponse
    {
        $category = $api->createCategory(['name' => $request->validated('name'), 'icon' => $request->validated('icon'), 'scope' => 'personal']);

        if ($request->expectsJson()) return response()->json(['data' => $category], 201);

        return to_route('categories.index')->with('success', 'Kategori pribadi berhasil ditambahkan dan dapat dipilih pada transaksi.');
    }
}
