<?php

use App\Http\Controllers\AdminCategoryController;
use App\Http\Controllers\AdminUserController;
use App\Http\Controllers\AdminTokenBundleController;
use App\Http\Controllers\AppController;
use App\Http\Controllers\AuthController;
use App\Http\Controllers\ProfileController;
use App\Http\Controllers\CategoryController;
use App\Http\Controllers\DashboardController;
use App\Http\Controllers\ExpenseController;
use App\Http\Controllers\TokenController;
use App\Http\Controllers\AiController;
use App\Http\Controllers\WishController;
use App\Http\Controllers\RecurringCostController;
use App\Http\Middleware\EnsureAdministrator;
use App\Http\Middleware\EnsureApiAuthenticated;
use Illuminate\Support\Facades\Route;

Route::get('/login', [AuthController::class, 'loginForm'])->name('login');
Route::post('/login', [AuthController::class, 'login'])->middleware('throttle:20,1');
Route::get('/register', [AuthController::class, 'registerForm'])->name('register');
Route::post('/register', [AuthController::class, 'register'])->middleware('throttle:10,1');
Route::middleware(EnsureApiAuthenticated::class)->group(function () {
    Route::redirect('/', '/app/dashboard');
    Route::any('/app/bank/{path?}', fn () => response()->view('errors.bank-retired', [], 410))->where('path', '.*');
    foreach (['/app/tips', '/anggaran/{path?}', '/app/rencana/{path?}'] as $retired) {
        Route::any($retired, fn()=>response()->view('errors.feature-retired', [], 410))->where('path','.*');
    }
    Route::get('/app/profile', [ProfileController::class,'edit'])->name('profile.edit');
    Route::patch('/app/profile', [ProfileController::class,'update'])->middleware('throttle:20,1')->name('profile.update');
    Route::patch('/app/profile/password', [ProfileController::class,'password'])->middleware('throttle:5,15')->name('profile.password');
    Route::get('/app/dashboard', DashboardController::class)->name('dashboard');
    Route::get('/app/transactions', [ExpenseController::class, 'index'])->name('expenses.index');
    Route::get('/app/transactions/create', [ExpenseController::class, 'create'])->name('expenses.create');
    Route::post('/app/transactions', [ExpenseController::class, 'store'])->name('expenses.store');
    Route::get('/app/transactions/{id}/edit', [ExpenseController::class, 'edit'])->whereNumber('id')->name('expenses.edit');
    Route::patch('/app/transactions/{id}', [ExpenseController::class, 'update'])->whereNumber('id')->name('expenses.update');
    Route::delete('/app/transactions/{id}', [ExpenseController::class, 'destroy'])->whereNumber('id')->name('expenses.destroy');
    Route::post('/app/wishes/preview', [WishController::class, 'preview'])->name('wishes.preview');
    Route::post('/app/wishes/{id}/savings', [WishController::class, 'saveMoney'])->whereNumber('id')->name('wishes.savings');
    Route::patch('/app/wishes/{id}/installments/{installmentId}', [WishController::class, 'editInstallment'])->whereNumber('id')->whereNumber('installmentId')->name('wishes.installments.update');
    Route::get('/app/wishes', [WishController::class, 'index'])->name('wishes.index');
    Route::get('/app/wishes/create', [WishController::class, 'create'])->name('wishes.create');
    Route::post('/app/wishes', [WishController::class, 'store'])->name('wishes.store');
    Route::get('/app/wishes/{id}', [WishController::class, 'show'])->whereNumber('id')->name('wishes.show');
    Route::get('/app/wishes/{id}/edit', [WishController::class, 'edit'])->whereNumber('id')->name('wishes.edit');
    Route::put('/app/wishes/{id}', [WishController::class, 'update'])->whereNumber('id')->name('wishes.update');
    Route::delete('/app/wishes/{id}', [WishController::class, 'destroy'])->whereNumber('id')->name('wishes.destroy');
    Route::post('/app/wishes/{id}/pay', [WishController::class, 'payCash'])->whereNumber('id')->name('wishes.pay');
    Route::post('/app/wishes/{id}/down-payment/pay', [WishController::class, 'payDownPayment'])->whereNumber('id')->name('wishes.down-payment.pay');
    Route::post('/app/wishes/{id}/installments/{installmentId}/pay', [WishController::class, 'payInstallment'])->whereNumber('id')->whereNumber('installmentId')->name('wishes.installments.pay');
    Route::post('/app/recurring-costs/run', [RecurringCostController::class, 'run'])->name('recurring.run');
    Route::post('/app/recurring-costs/{id}/occurrences/{occurrence}/confirm', [RecurringCostController::class, 'confirm'])->whereNumber('id')->whereNumber('occurrence')->name('recurring.confirm');
    Route::patch('/app/recurring-costs/{id}/occurrences/{occurrence}', [RecurringCostController::class, 'editOccurrence'])->whereNumber('id')->whereNumber('occurrence')->name('recurring.occurrence.edit');
    Route::get('/app/reports/expenses.pdf', [ExpenseController::class, 'pdf'])->name('expenses.pdf');
    Route::get('/app/transactions/{id}/receipt', [ExpenseController::class, 'receipt'])->whereNumber('id')->name('expenses.receipt');
    Route::get('/app/recurring-costs', [RecurringCostController::class, 'index'])->name('recurring.index');
    Route::get('/app/recurring-costs/create', [RecurringCostController::class, 'create'])->name('recurring.create');
    Route::post('/app/recurring-costs/preview', [RecurringCostController::class, 'preview'])->name('recurring.preview');
    Route::post('/app/recurring-costs', [RecurringCostController::class, 'store'])->name('recurring.store');
    Route::get('/app/recurring-costs/{id}', [RecurringCostController::class, 'show'])->whereNumber('id')->name('recurring.show');
    Route::get('/app/recurring-costs/{id}/edit', [RecurringCostController::class, 'edit'])->whereNumber('id')->name('recurring.edit');
    Route::patch('/app/recurring-costs/{id}', [RecurringCostController::class, 'update'])->whereNumber('id')->name('recurring.update');
    Route::patch('/app/recurring-costs/{id}/status', [RecurringCostController::class, 'status'])->whereNumber('id')->name('recurring.status');
    Route::delete('/app/recurring-costs/{id}', [RecurringCostController::class, 'destroy'])->whereNumber('id')->name('recurring.destroy');
    Route::get('/kategori/{id}/ubah', [CategoryController::class, 'edit'])->whereNumber('id')->name('categories.edit');
    Route::patch('/kategori/{id}', [CategoryController::class, 'update'])->whereNumber('id')->name('categories.update');
    Route::delete('/kategori/{id}', [CategoryController::class, 'destroy'])->whereNumber('id')->name('categories.destroy');
    Route::get('/kategori', CategoryController::class)->name('categories.index');
    Route::post('/kategori', [CategoryController::class, 'store'])->middleware('throttle:20,1')->name('categories.store');
    Route::get('/aplikasi', AppController::class)->name('application');
    Route::get('/app/token-bundles', [TokenController::class, 'index'])->name('tokens.index');
    Route::post('/app/ai-subscription', [TokenController::class, 'subscribe'])->middleware('throttle:10,1')->name('ai-subscription.store');
    Route::post('/app/ai-subscription/cancel', [TokenController::class, 'cancelSubscription'])->middleware('throttle:10,1')->name('ai-subscription.cancel');
    Route::get('/app/token-wallet', [AiController::class, 'wallet'])->name('tokens.wallet');
    
    Route::get('/app/ai-analysis', [AiController::class, 'analysis'])
        ->name('ai.analysis');

    Route::post('/app/ai-analysis/new', [AiController::class, 'newChat'])
        ->name('ai.new-chat');

    Route::post('/app/ai-analysis', [AiController::class, 'analyze'])
        ->middleware('throttle:8,1')
        ->name('ai.analyze');

    Route::delete('/app/ai-analysis/{chat}', [AiController::class, 'deleteChat'])
        ->whereUuid('chat')
        ->name('ai.delete-chat');

    Route::post('/app/token-bundles/{id}/new-order', [TokenController::class, 'newOrder'])->whereNumber('id')->name('tokens.new-order');
    Route::get('/app/token-purchases/updates', [TokenController::class, 'updates'])->name('token-purchases.updates');
    Route::get('/app/token-purchases', [TokenController::class, 'purchases'])->name('token-purchases.index');
    Route::post('/app/token-purchases', [TokenController::class, 'store'])->name('token-purchases.store');
    Route::get('/app/token-purchases/{orderId}', [TokenController::class, 'show'])->where('orderId', 'SOA-[0-9a-f-]{36}')->name('token-purchases.show');
    Route::get('/app/token-purchases/{orderId}/checkout', [TokenController::class, 'checkout'])->where('orderId', 'SOA-[0-9a-f-]{36}')->name('token-purchases.checkout');
    Route::post('/app/token-purchases/{orderId}/checkout', [TokenController::class, 'startCheckout'])->where('orderId', 'SOA-[0-9a-f-]{36}')->name('token-purchases.checkout.start');
    Route::post('/app/token-purchases/{orderId}/status', [TokenController::class, 'autoStatus'])->middleware('throttle:30,1')->where('orderId', 'SOA-[0-9a-f-]{36}')->name('token-purchases.status');
    Route::post('/app/token-purchases/{orderId}/sync', [TokenController::class, 'syncPayment'])->where('orderId', 'SOA-[0-9a-f-]{36}')->name('token-purchases.sync');
    Route::middleware(EnsureAdministrator::class)->prefix('app/admin')->name('admin.')->where(['id' => '[0-9]+'])->group(function () {
        Route::get('/users', [AdminUserController::class, 'index'])->name('users.index');
        Route::patch('/users/{id}/ban', [AdminUserController::class, 'ban'])->name('users.ban');
        Route::resource('token-bundles', AdminTokenBundleController::class)->except('show')->parameters(['token-bundles' => 'id'])->names('bundles');
        Route::resource('categories', AdminCategoryController::class)->except('show')->parameters(['categories' => 'id']);
    });
    Route::post('/logout', [AuthController::class, 'logout'])->name('logout');
    Route::get('/pengeluaran', fn () => redirect()->route('expenses.index', request()->query()));
    Route::redirect('/pengeluaran/tambah', '/app/transactions/create');
});
