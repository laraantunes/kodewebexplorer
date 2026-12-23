// Interface theme (dark, light or automatic), kept in this browser. Loaded in <head>,
// before anything is painted, so the page never flashes in the other theme.
(function () {
    const KEY = 'kw_explorer_theme';
    const MODES = ['dark', 'light', 'auto'];
    const root = document.documentElement;
    const system = window.matchMedia('(prefers-color-scheme: light)');

    function get() {
        let mode = null;
        try { mode = localStorage.getItem(KEY); } catch (e) {}
        return MODES.includes(mode) ? mode : 'dark';
    }
    const isLight = () => get() === 'light' || (get() === 'auto' && system.matches);

    function apply() {
        const theme = isLight() ? 'light' : 'dark';
        const changed = root.dataset.theme && root.dataset.theme !== theme;
        root.dataset.theme = theme;
        const meta = document.querySelector('meta[name="theme-color"]');
        if (meta) meta.content = theme === 'light' ? '#ffffff' : '#140523';
        if (changed) document.dispatchEvent(new CustomEvent('kodeweb-theme', { detail: { theme } }));
    }

    system.addEventListener('change', apply);
    window.addEventListener('storage', (e) => { if (e.key === KEY || e.key === null) apply(); }); // other tabs
    apply();

    window.KodeWebTheme = {
        get,
        set(mode) {
            try { localStorage.setItem(KEY, MODES.includes(mode) ? mode : 'dark'); } catch (e) {}
            apply();
        },
        isLight
    };
})();
