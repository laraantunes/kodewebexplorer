// tv/core/router.js - Pilha de telas e camadas (Início, Pasta, Item, Locais, diálogos)
// Uma camada: { name, el, overlay?, hints, first(), onKey(cmd), onBack(), onShow(), onHide(), destroy() }.
// O "voltar" do navegador e do controle remoto da TV cai numa entrada de histórico de guarda
// e vira o mesmo Voltar do app; abrir e fechar telas não depende do histórico.
(function () {
    const TV = window.TV;
    const stack = [];
    let host = null;

    const top = () => stack[stack.length - 1] || null;

    function show(layer) {
        layer.el.hidden = false;
        layer.el.classList.remove('is-under');
        TV.hints(layer.hints || []);
        if (layer.onShow) layer.onShow();
    }

    function push(layer) {
        const prev = top();
        if (prev) {
            TV.focus.rememberKey(prev);
            if (layer.overlay) prev.el.classList.add('is-under');
            else { prev.el.hidden = true; if (prev.onHide) prev.onHide(); }
        }
        layer.el.classList.add('tv-layer');
        if (layer.overlay) layer.el.classList.add('tv-overlay');
        stack.push(layer);
        host.append(layer.el);
        show(layer);
        TV.focus.enter(layer, layer.focusOnEnter);
        return layer;
    }

    /** Tira a camada do topo (ou a camada indicada, que precisa ser a do topo). */
    function pop(layer) {
        if (layer && top() !== layer) {
            // Camada já fechada (clique duplo, por exemplo)
            const i = stack.indexOf(layer);
            if (i < 0) return;
            stack.splice(i, 1);
            if (layer.destroy) layer.destroy();
            layer.el.remove();
            return;
        }
        if (stack.length <= 1) return;
        const gone = stack.pop();
        if (gone.onHide) gone.onHide();
        if (gone.destroy) gone.destroy();
        gone.el.remove();
        const now = top();
        // Camadas por baixo de um diálogo também saem do modo "por baixo"
        stack.forEach((l, i) => { if (i < stack.length - 1 && !stack[i + 1].overlay) l.el.hidden = true; });
        show(now);
        TV.focus.enter(now, now.lastFocus);
    }

    /** Troca a tela do topo por outra (subir uma pasta sem empilhar). */
    function replace(layer) {
        if (stack.length > 1) {
            const gone = stack.pop();
            if (gone.onHide) gone.onHide();
            if (gone.destroy) gone.destroy();
            gone.el.remove();
        }
        return push(layer);
    }

    /** Volta um passo: a tela decide primeiro (fechar a busca, sair do zoom...). */
    function back() {
        const l = top();
        if (!l) return;
        if (l.onBack && l.onBack()) return;
        if (stack.length > 1) pop();
        else TV.askExit();
    }

    /** Volta direto ao Início (Backspace segurado). */
    function home() {
        while (stack.length > 1) {
            const gone = stack.pop();
            if (gone.onHide) gone.onHide();
            if (gone.destroy) gone.destroy();
            gone.el.remove();
        }
        const root = top();
        if (root) {
            show(root);
            if (root.refresh) root.refresh();
            TV.focus.enter(root, root.lastFocus);
        }
    }

    function init() {
        host = document.getElementById('tv-layers');
        history.replaceState({ tv: 'base' }, '');
        history.pushState({ tv: 'guard' }, '');
        window.addEventListener('popstate', () => {
            if (TV.leaving) return;
            // Recoloca a guarda e trata como Voltar
            history.pushState({ tv: 'guard' }, '');
            back();
        });
    }

    TV.router = {
        init, push, pop, replace, back, home, top,
        get depth() { return stack.length; },
        find: (pred) => stack.slice().reverse().find(pred) || null,
        all: () => stack.slice(),
    };
})();
