// tv/screens/help.js - Atalhos do teclado e do controle
(function () {
    const TV = window.TV;
    const { h, f } = TV;

    const ROWS = [
        ['Mover o cursor', '← → ↑ ↓', 'Direcional ou analógico'],
        ['Abrir / confirmar', 'Enter', 'A'],
        ['Voltar um passo', 'Backspace ou Esc', 'B'],
        ['Voltar ao Início', 'Backspace segurado', 'B segurado'],
        ['Locais (menu lateral)', 'M', 'Start'],
        ['Buscar', '/', 'Select'],
        ['Ações do item (nas pastas)', 'Enter segurado', 'Y'],
        ['Marcar item (nas pastas)', 'Espaço', 'X'],
        ['Pular para a letra (nas pastas)', 'A–Z (menos M)', '→ até a barra de letras'],
        ['Trocar o tipo mostrado (nas pastas)', '[ e ]', 'LB e RB'],
        ['Item anterior / próximo (item aberto)', '[ e ]', 'LB e RB'],
        ['Foto anterior / próxima, página do PDF', '← e →', 'Direcional'],
        ['Vídeo e música: voltar / avançar 10 s', '← e →', 'Direcional'],
        ['Vídeo e música: pausar e tocar', 'Enter, Espaço ou Play/Pause', 'A ou X'],
        ['Controles e "Nesta pasta" (item aberto)', '↓', 'Direcional'],
        ['Zoom (foto, PDF, texto)', '+ e −', 'LT e RT'],
        ['Detalhes (no item aberto)', 'I', 'Y › Detalhes'],
        ['Ações do item aberto', 'Enter segurado', 'Y'],
        ['Esta tela', '?', 'Start › Atalhos'],
    ];

    function open() {
        const top = TV.router.top();
        if (top && top.name === 'help') return;
        const table = h('div', { class: 'tv-shortcuts' },
            h('div', { class: 'th', text: 'Ação' }), h('div', { class: 'th', text: 'Teclado' }), h('div', { class: 'th', text: 'Controle' }),
            ROWS.map((r) => [h('div', { text: r[0] }), h('div', null, h('span', { class: 'tv-kbd mono', text: r[1] })), h('div', { text: r[2] })]));
        const scroll = h('div', { class: 'tv-scroll' }, table,
            h('p', { style: { marginTop: '1rem', fontSize: '.92rem' }, text: 'O mouse também funciona: mover leva o cursor ao item e o clique abre. O botão direito é o mesmo que Enter segurado.' }));
        const close = f(h('button', { class: 'tv-btn is-primary', text: 'Fechar' }), { act: () => TV.router.pop(layer) });
        const el = h('div', null,
            h('div', { class: 'tv-backdrop', onclick: () => TV.router.pop(layer) }),
            h('div', { class: 'tv-dialog is-wide', role: 'dialog', 'aria-label': 'Atalhos', style: { display: 'flex' } },
                h('h2', { text: 'Atalhos' }), scroll, h('div', { class: 'tv-actions' }, close)));
        const layer = {
            name: 'help', overlay: true, el,
            hints: [{ k: '↑ ↓', label: 'Rolar' }, { k: 'Enter', p: 'A', label: 'Fechar' }, { k: 'Backspace', p: 'B', label: 'Fechar' }],
            first: () => close,
            onKey(cmd) {
                // As setas rolam a tabela; o único botão é Fechar
                if (cmd === 'up' || cmd === 'down') { scroll.scrollBy({ top: (cmd === 'down' ? 1 : -1) * scroll.clientHeight * 0.6, behavior: 'smooth' }); return true; }
                if (cmd === 'help') { TV.router.pop(layer); return true; }
                return cmd === 'left' || cmd === 'right';
            },
        };
        TV.router.push(layer);
    }

    TV.help = { open };
})();
