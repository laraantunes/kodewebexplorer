<!-- MODAL PERMISSÕES (CHMOD) -->
<div class="modal-overlay" id="modal-chmod">
    <div class="modal-window" style="max-width: 420px;">
        <div class="modal-header">
            <div class="modal-title">🔐 Permissões</div>
            <button class="modal-close" onclick="closeModal('modal-chmod')">✕</button>
        </div>
        <form onsubmit="submitChmod(event)">
            <div class="modal-body">
                <div class="kwx-chmod-name" id="chmod-item-name"></div>
                <table class="kwx-chmod-grid">
                    <thead><tr><th></th><th>Ler</th><th>Gravar</th><th>Executar</th></tr></thead>
                    <tbody>
                        <tr data-who="0"><th>Dono</th><td><input type="checkbox" data-bit="4"></td><td><input type="checkbox" data-bit="2"></td><td><input type="checkbox" data-bit="1"></td></tr>
                        <tr data-who="1"><th>Grupo</th><td><input type="checkbox" data-bit="4"></td><td><input type="checkbox" data-bit="2"></td><td><input type="checkbox" data-bit="1"></td></tr>
                        <tr data-who="2"><th>Outros</th><td><input type="checkbox" data-bit="4"></td><td><input type="checkbox" data-bit="2"></td><td><input type="checkbox" data-bit="1"></td></tr>
                    </tbody>
                </table>
                <label class="kwx-chmod-octal">Número: <input type="text" id="chmod-octal" maxlength="4" inputmode="numeric" pattern="0?[0-7]{3}" required></label>
                <div id="chmod-recursive-box" style="display: none;">
                    <label class="kwx-chmod-check"><input type="checkbox" id="chmod-recursive"> Aplicar também a tudo dentro da pasta</label>
                    <label class="kwx-chmod-octal" id="chmod-files-row" style="display: none;">Arquivos dentro: <input type="text" id="chmod-files-octal" maxlength="4" inputmode="numeric" pattern="0?[0-7]{3}"></label>
                    <div class="kwx-chmod-hint" id="chmod-files-hint" style="display: none;">As subpastas recebem o número acima.</div>
                </div>
            </div>
            <div class="modal-footer">
                <button type="button" class="btn-detail" onclick="closeModal('modal-chmod')">Cancelar</button>
                <button type="submit" class="btn-action" style="background: var(--accent); color: var(--on-accent, #fff); font-weight: 600;">Aplicar</button>
            </div>
        </form>
    </div>
</div>
