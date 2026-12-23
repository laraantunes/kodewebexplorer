<!-- MODAL DOS LINKS COMPARTILHADOS: listar, copiar, renovar, revogar e criar link novo -->
<div class="modal-overlay" id="modal-shares">
    <div class="modal-window" style="max-width: 680px;">
        <div class="modal-header">
            <div class="modal-title" id="shares-modal-title">🔗 Links compartilhados</div>
            <button class="modal-close" onclick="closeModal('modal-shares')">✕</button>
        </div>
        <div class="modal-body" style="max-height: 65vh; overflow-y: auto;">
            <form id="share-new-form" class="kwx-share-form" style="display: none;" onsubmit="event.preventDefault(); submitNewShare();">
                <div class="kwx-share-form-title">Novo link para <strong id="share-new-name"></strong></div>
                <div class="kwx-share-form-row">
                    <label for="share-new-days">Validade</label>
                    <select id="share-new-days">
                        <option value="1">1 dia</option>
                        <option value="7" selected>7 dias</option>
                        <option value="30">30 dias</option>
                        <option value="0">Sem validade</option>
                    </select>
                </div>
                <div class="kwx-share-form-row">
                    <label for="share-new-password">Senha (opcional)</label>
                    <input type="text" id="share-new-password" autocomplete="off" placeholder="Deixe em branco para abrir sem senha">
                </div>
                <label class="kwx-share-check"><input type="checkbox" id="share-new-download" checked> Permitir baixar</label>
                <label class="kwx-share-check" id="share-new-zip-row"><input type="checkbox" id="share-new-zip"> Permitir baixar a pasta em .zip</label>
                <div style="display: flex; gap: 8px; justify-content: flex-end; margin-top: 10px;">
                    <button type="button" class="btn-detail" onclick="hideNewShareForm()">Cancelar</button>
                    <button type="submit" class="btn-action" style="background: var(--accent); color: var(--on-accent, #fff);">Criar e copiar link</button>
                </div>
            </form>
            <div id="shares-list" class="kwx-manage-list">Carregando...</div>
        </div>
        <div class="modal-footer">
            <button class="btn-detail" onclick="closeModal('modal-shares')">Fechar</button>
        </div>
    </div>
</div>
