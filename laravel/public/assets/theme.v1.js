(() => {
    'use strict';
    const root=document.documentElement;
    const media=window.matchMedia('(prefers-color-scheme: dark)');
    const allowed=['system','light','dark'];
    let preference=allowed.includes(root.dataset.themePreference)?root.dataset.themePreference:'system';
    const apply=()=>{
        const resolved=preference==='system'?(media.matches?'dark':'light'):preference;
        root.dataset.theme=resolved;root.dataset.themePreference=preference;
        document.querySelector('meta[name="theme-color"]')?.setAttribute('content',resolved==='dark'?'#111918':'#0f766e');
        window.dispatchEvent(new Event('soa:theme'));
    };
    apply();media.addEventListener('change',()=>{if(preference==='system')apply();});
    document.addEventListener('DOMContentLoaded',()=>{
        const checked=document.querySelector('[data-theme-choice]:checked');
        if(checked&&allowed.includes(checked.value)){preference=checked.value;apply();}
        document.querySelectorAll('[data-theme-choice]').forEach(choice=>choice.addEventListener('change',()=>{if(choice.checked&&allowed.includes(choice.value)){preference=choice.value;apply();}}));
    });
})();
