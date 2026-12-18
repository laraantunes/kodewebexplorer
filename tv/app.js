// tv/app.js - Início do Modo TV: tela de entrada, tela cheia, Início e saída para o Explorer
(function () {
    const TV = window.TV;

    /** Pasta que o Explorer deve abrir ao sair: a da tela atual, ou a de onde o Modo TV foi aberto. */
    function currentPath() {
        const l = TV.router.find((x) => x.name === 'folder' || x.name === 'item' || x.name === 'viewer');
        return l ? l.path : (TV.BOOT.start || '');
    }

    TV.exit = function (path) {
        TV.leaving = true;
        if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
        const p = path != null ? path : currentPath();
        location.href = 'index.php' + (p ? '?dir=' + encodeURIComponent(p) : '');
    };

    TV.askExit = async function () {
        if (await TV.confirm({ title: 'Sair do Modo TV?', text: 'O Explorer abre na pasta em que você estava.', ok: 'Sair', cancel: 'Ficar' })) TV.exit();
    };

    TV.openSearch = function () {
        TV.toast('A busca do Modo TV ainda não está pronta. Use Locais ou as pastas.');
    };

    // ---------------------------------------------------------------- entrada: o navegador só deixa entrar em tela cheia depois de um gesto
    const gateEl = document.getElementById('tv-gate');
    TV.gate = {
        waiting: !!(document.fullscreenEnabled && !document.fullscreenElement),
        open() {
            if (!this.waiting) return;
            this.waiting = false;
            const root = document.documentElement;
            if (root.requestFullscreen) {
                root.requestFullscreen({ navigationUI: 'hide' })
                    .catch(() => TV.toast('O navegador não abriu a tela cheia. A tecla F11 também funciona.', 5000));
            }
            gateEl.hidden = true;
            TV.focus.place(false);
        },
    };
    if (!TV.gate.waiting) gateEl.hidden = true;

    TV.focus.init();
    TV.router.init();
    TV.input.init();

    TV.home.layer = TV.home.create();
    TV.router.push(TV.home.layer);
    // Vinda do Explorer numa subpasta: Backspace sobe pelas pastas até a raiz
    if (TV.BOOT.start) TV.openFolder(TV.BOOT.start, { upOnBack: true });
})();
