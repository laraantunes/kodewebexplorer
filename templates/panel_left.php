<?php require_once dirname(__DIR__) . '/api/workspaces_lib.php'; ?>
<!-- Painel Esquerdo (Árvore de Exploração do Servidor) -->
<aside class="panel" id="panel-left">
    <div class="panel-header">
        <span>Pastas</span>
        <div class="panel-actions">
            <button class="icon-btn" onclick="openNewItemModal('folder')" title="Criar Pasta na seleção">+📁</button>
            <button class="icon-btn" onclick="openNewItemModal('file')" title="Criar Arquivo na seleção">+📄</button>
            <button class="icon-btn" onclick="loadTreeRoot()" title="Recarregar Árvore Completa">🔄</button>
        </div>
    </div>
    
    <div class="kwx-ws-switch">
        <button type="button" class="kwx-ws-switch-btn" id="kwx-ws-switch-btn" onclick="toggleWorkspaceMenu(event)" aria-haspopup="menu" aria-expanded="false" title="Workspace ativo: <?= htmlspecialchars(str_replace('\\', '/', $resolved_ws)) ?>">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true" class="kwx-ws-switch-icon"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>
            <span class="kwx-ws-switch-name" id="kwx-ws-switch-name"><?= htmlspecialchars(kwx_ws_name_for($resolved_ws)) ?></span>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
        </button>
        <div class="kwx-ws-menu" id="kwx-ws-menu" role="menu" hidden></div>
    </div>

    <div class="kwx-favorites" id="kwx-favorites" style="display: none;">
        <div class="kwx-favorites-title">⭐ Favoritas</div>
        <ul id="kwx-favorites-list"></ul>
    </div>

    <div class="tree-container" id="tree-root-container">
        <!-- Estrutura da árvore montada via Javascript Vanilla -->
        <ul class="tree-list root-list" id="main-tree-ul">
            <li style="text-align: center; color: var(--text-muted); font-size: 12px; padding: 20px;">Carregando diretórios...</li>
        </ul>
    </div>

    <div class="kwx-left-footer">
        <button type="button" onclick="openSharesModal()" title="Ver, renovar e revogar os links públicos">🔗 Links compartilhados</button>
        <button type="button" onclick="openTrashModal()" title="Restaurar itens excluídos nos últimos 30 dias">🗑️ Lixeira</button>
    </div>
</aside>
