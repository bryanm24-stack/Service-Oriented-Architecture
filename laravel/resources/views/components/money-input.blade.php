@props(['name', 'id' => null, 'value' => '', 'required' => false])
<input type="text" inputmode="decimal" name="{{ $name }}" id="{{ $id ?? $name }}" value="{{ $value }}" maxlength="24" @required($required) {{ $attributes }}>
<p class="field-help">Format 15000.50 atau 15.000,50. Maksimal dua angka desimal.</p>
