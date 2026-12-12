<?php

namespace App\Support;

use InvalidArgumentException;

final class Money
{
    public static function input(string|int $value): string
    {
        $value = trim((string) $value);
        if (preg_match('/^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/D', $value)) {
            $value = str_replace(',', '.', str_replace('.', '', $value));
        } elseif (preg_match('/^\d+,\d{1,2}$/D', $value)) {
            $value = str_replace(',', '.', $value);
        }
        if (! preg_match('/^\d{1,13}(?:\.\d{1,2})?$/D', $value)) {
            throw new InvalidArgumentException('Gunakan 15000.50 atau 15.000,50; maksimal dua desimal.');
        }
        return self::decimal(self::cents($value));
    }

    public static function normalizeInputs(\Illuminate\Http\Request $request, array $fields, bool $throw = true): void
    {
        foreach ($fields as $field) {
            if (! $request->filled($field)) continue;
            $value = $request->input($field);
            if (! is_string($value) && ! is_int($value)) continue;
            try {
                $request->merge([$field => self::input($value)]);
            } catch (InvalidArgumentException) {
                if (! $throw) continue;
                throw \Illuminate\Validation\ValidationException::withMessages([$field => 'Gunakan 15000.50 atau 15.000,50; maksimal dua desimal dan 13 digit rupiah.']);
            }
        }
    }

    public static function cents(string|int $value): int
    {
        $value = (string) $value;
        if (! preg_match('/^(-?)(\d{1,13})(?:\.(\d{1,2}))?$/D', $value, $parts)) {
            throw new InvalidArgumentException('Format nominal tidak valid.');
        }
        $cents = (int) $parts[2] * 100 + (int) str_pad($parts[3] ?? '', 2, '0');

        return $parts[1] === '-' ? -$cents : $cents;
    }

    public static function decimal(int $cents): string
    {
        return ($cents < 0 ? '-' : '').intdiv(abs($cents), 100).'.'.str_pad((string) (abs($cents) % 100), 2, '0', STR_PAD_LEFT);
    }

    // Database aggregates can exceed the precision of one DECIMAL(15,2) transaction.
    public static function displayDecimal(string $value): string
    {
        if (! preg_match('/^(-?)(\d+)(?:\.(\d{1,2}))?$/D', $value, $m)) {
            throw new InvalidArgumentException('Format nominal tidak valid.');
        }
        $fraction = str_pad($m[3] ?? '', 2, '0');
        return ($m[1] ? '−' : '').'Rp'.preg_replace('/\B(?=(\d{3})+(?!\d))/', '.', $m[2]).($fraction === '00' ? '' : ','.$fraction);
    }

    public static function rupiah(int $cents): string
    {
        $amount = abs($cents);
        $whole = preg_replace('/\B(?=(\d{3})+(?!\d))/', '.', (string) intdiv($amount, 100));
        $fraction = $amount % 100;

        return ($cents < 0 ? '−' : '').'Rp'.$whole.($fraction ? ','.str_pad((string) $fraction, 2, '0', STR_PAD_LEFT) : '');
    }
}
