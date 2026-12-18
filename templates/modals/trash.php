<!-- MODAL DA LIXEIRA: itens excluídos ficam 30 dias aqui antes de serem excluídos completamente -->
<div class="modal-overlay" id="modal-trash">
    <div class="modal-window" style="max-width: 640px;">
        <div class="modal-header">
            <div class="modal-title">🗑️ Lixeira</div>
            <button class="modal-close" onclick="closeModal('modal-trash')">✕</button>
        </div>
        <div class="modal-body" style="max-height: 60vh; overflow-y: auto;">
            <p style="font-size: 12px; color: var(--text-muted); margin: 0 0 12px;">Os itens excluídos ficam aqui por 30 dias. Depois disso, são excluídos completamente.</p>
            <div id="trash-list" class="kwx-manage-list">Carregando...</div>
        </div>
        <div class="modal-footer">
            <button class="btn-detail" id="trash-empty-btn" onclick="emptyTrash()" style="color: var(--accent-danger);">Esvaziar Lixeira</button>
            <button class="btn-detail" onclick="closeModal('modal-trash')">Fechar</button>
        </div>
    </div>
</div>
