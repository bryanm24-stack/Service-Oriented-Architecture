
(() => {
    const textarea = document.getElementById('aiQuestion');
    const form = document.getElementById('aiChatForm');
    const conversation = document.getElementById('aiConversation');

    if (!textarea || !form) return;

    // Otomatis menyesuaikan tinggi input
    const resize = () => {
        textarea.style.height = 'auto';

        textarea.style.height =
            `${Math.min(textarea.scrollHeight, 150)}px`;
    };

    textarea.addEventListener('input', resize);

    resize();

    // Tombol saran pertanyaan
    document.querySelectorAll('[data-ai-prompt]')
        .forEach((button) => {

            button.addEventListener('click', () => {

                textarea.value =
                    button.dataset.aiPrompt || '';

                resize();

                textarea.focus();
            });

        });

    // Validasi sebelum mengirim
    form.addEventListener('submit', (event) => {

        if (textarea.value.trim().length < 8) {

            event.preventDefault();

            textarea.focus();

            return;
        }

        const submit = form.querySelector(
            'button[type="submit"]'
        );

        if (submit) {

            submit.disabled = true;

            submit.textContent = '…';
        }

    });

    // Scroll otomatis ke pesan terbaru
    if (
        conversation &&
        conversation.querySelector('.ai-message-list')
    ) {

        conversation.scrollTop =
            conversation.scrollHeight;

    }

})();
