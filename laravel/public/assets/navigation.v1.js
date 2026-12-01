(() => {
    'use strict';

    // Each navigation has its own accordion, including older details browsers.
    document.querySelectorAll('[data-sidebar-navigation]').forEach((navigation) => {
        const groups = [...navigation.querySelectorAll('.navigation-group')];
        groups.forEach((group) => {
            group.addEventListener('toggle', () => {
                if (!group.open) return;
                groups.forEach((other) => { if (other !== group) other.open = false; });
            });
        });
    });

    const dialog = document.getElementById('navigation-dialog');
    if (!(dialog instanceof HTMLDialogElement)) return;
    const triggers = [...document.querySelectorAll('[data-open-navigation]')];
    const mobile = matchMedia('(max-width: 1023px)');
    let opener = null;

    triggers.forEach((trigger) => {
        trigger.addEventListener('click', () => {
            if (dialog.open || !mobile.matches) return;
            opener = trigger;
            dialog.showModal();
            document.body.classList.add('navigation-open');
            triggers.forEach((button) => button.setAttribute('aria-expanded', 'true'));
        });
    });
    dialog.addEventListener('close', () => {
        document.body.classList.remove('navigation-open');
        triggers.forEach((button) => button.setAttribute('aria-expanded', 'false'));
        opener?.focus({ preventScroll: true });
        opener = null;
    });
    dialog.addEventListener('click', (event) => {
        if (event.target !== dialog) return;
        const box = dialog.getBoundingClientRect();
        if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close();
    });
    mobile.addEventListener('change', () => { if (!mobile.matches && dialog.open) dialog.close(); });
})();
