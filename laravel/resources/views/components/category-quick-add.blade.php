@props(['target' => 'id_category'])
<dialog id="category-quick-dialog" class="dialog" aria-labelledby="category-quick-title">
    <h2 id="category-quick-title">Tambah kategori pribadi</h2>
    <p class="muted small">Catatan yang sedang Anda isi tetap tersimpan di halaman ini.</p>
    <form action="{{ route('categories.store') }}" method="post" data-category-quick-form data-target="{{ $target }}">
        @csrf
        <div class="field"><label for="quick-category-name">Nama kategori</label>
            <input id="quick-category-name" name="name" required maxlength="100" autocomplete="off" aria-describedby="quick-category-error"></div>
        <p id="quick-category-error" class="field-error" role="alert" hidden></p>
        <div class="dialog-actions"><button class="button secondary" type="button" data-close-dialog>Batal</button><button class="button" type="submit">Simpan kategori</button></div>
    </form>
</dialog>
