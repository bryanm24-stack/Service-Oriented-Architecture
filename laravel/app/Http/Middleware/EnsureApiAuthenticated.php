<?php

namespace App\Http\Middleware;

use App\Services\AuthApi;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

final class EnsureApiAuthenticated
{
    public function handle(Request $request, Closure $next): Response
    {
        app(AuthApi::class)->ensure();

        $response = $next($request);
        $response->headers->set('Cache-Control', 'no-store, private, max-age=0');
        $response->headers->set('Pragma', 'no-cache');
        $response->headers->set('Vary', 'Cookie');
        return $response;
    }
}
