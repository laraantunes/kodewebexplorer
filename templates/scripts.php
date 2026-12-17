<!-- Carregamento Modular de Scripts Javascript Vanilla -->
<script src="<?= kwx_asset('app/api.js') ?>"></script>
<script src="<?= kwx_asset('app/state.js') ?>"></script>
<script src="<?= kwx_asset('app/explorer.js') ?>"></script>
<script src="<?= kwx_asset('app/view.js') ?>"></script>
<script src="<?= kwx_asset('app/terminal.js') ?>"></script>
<script src="<?= kwx_asset('app/details.js') ?>"></script>
<script src="<?= kwx_asset('app/viewer.js') ?>"></script>
<script src="<?= kwx_asset('app/init.js') ?>"></script>
<script src="<?= kwx_asset('app/manage.js') ?>"></script>
<script src="<?= kwx_asset('app/workspaces.js') ?>"></script>

<script>
// Registro do Service Worker PWA
if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('sw.js')
            .then(reg => console.log('Service Worker PWA ativado:', reg.scope))
            .catch(err => console.warn('Erro na ativação SW:', err));
    });
}
</script>
