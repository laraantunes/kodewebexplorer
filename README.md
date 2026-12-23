# KodeWeb Explorer

O **KodeWeb Explorer** é uma ferramenta focada e extremamente leve para navegação e gerenciamento de arquivos. Faz parte do ecossistema KodeWeb (ao lado da KodeWeb IDE), desenvolvido inteiramente em PHP, HTML, CSS e JavaScript sem dependências externas pesadas, garantindo o máximo de performance.

## 🚀 Funcionalidades

- **Gerenciador de Arquivos Simples e Direto**: Crie, edite, exclua, mova e renomeie arquivos do seu servidor ou computador local através de uma interface web clean.
- **Upload e Download Rápidos**: Faça upload de arquivos e pastas com suporte a *drag-and-drop* e faça download de pastas inteiras como `.zip`.
- **Upload de Arquivos Grandes**: Arquivos acima de 5 MB vão em partes e, se a conexão cair, o envio continua de onde parou (botão **Retomar**). O limite `upload_max_filesize` do PHP deixa de limitar o tamanho do arquivo.
- **Compactar e Extrair**: Compacte a seleção em um `.zip` e use **Extrair aqui** em arquivos `.zip` (o conteúdo vai para uma pasta nova; caminhos que tentariam sair dela são recusados).
- **Ordenar e Filtrar**: Ordene por nome, tamanho, tipo ou data e filtre por tipo (pastas, imagens, código, documentos...). A escolha fica lembrada em cada pasta.
- **Navegação Visual Intuitiva**: Explore as pastas do seu sistema com uma hierarquia limpa.
- **Tema da Interface**: Escuro, claro ou automático (acompanha o sistema), em **Opções › Interface**.
- **Pastas Favoritas**: Fixe pastas no topo da barra lateral pelo menu de contexto.
- **Visualizador e Editor Integrados**: Imagens, áudio, vídeo, PDF, planilhas, documentos do Word e apresentações abrem no navegador. Código abre com destaque de sintaxe para dezenas de linguagens e pode ser editado e salvo (`Ctrl+S`).
- **Prévia de Markdown**: Arquivos `.md` abrem formatados (com o conteúdo higienizado), com botão para alternar entre a prévia e o código.
- **Painel de Detalhes**: Tamanho, data, permissões e caminho do item. O **tamanho total de uma pasta** é calculado quando você pede, e em servidores Linux/macOS as **permissões (chmod)** podem ser alteradas, inclusive para tudo dentro de uma pasta.
- **Links Compartilhados**: Gere links públicos para arquivos e pastas, com validade, senha opcional e permissão para baixar. Na tela **Links compartilhados** é possível ver os acessos, renovar e revogar.
- **Lixeira**: Itens excluídos vão para a lixeira e podem ser restaurados por 30 dias (ou desfeitos direto no aviso).
- **Abrir na IDE**: Com a [KodeWeb IDE](https://github.com/laraantunes/kodeweb) instalada ao lado (pasta `kodeweb`), ou com `IDE_URL` definido no `.env`, o menu de contexto dos arquivos abre o arquivo direto na IDE.
- **Modo TV**: Interface em tela cheia para TV, com teclado, controle remoto, mouse ou controle de videogame. Fotos, vídeos, músicas, PDFs e textos abrem em tela cheia (veja abaixo).
- **Leveza Absoluta**: Não utiliza Composer nem extensões pesadas do PHP. 
- **Auto-Updater**: Atualização integrada com as *releases* do repositório no GitHub para manter a ferramenta sempre na última versão com apenas um clique!

## 📺 Modo TV

Uma interface à parte (`tv.php`), feita para a TV da sala: tudo é alcançável só com as **setas, Enter e Backspace**.

- **Para entrar:** botão **📺 Modo TV** no topo do Explorer (ou no menu do celular), atalho **Shift+F11** ou o atalho "Modo TV" do aplicativo instalado. Ele abre na pasta em que você estava, e **Sair** volta para o Explorer na pasta da tela.
- **Início:** continuar assistindo (vídeos que pararam no meio), pastas favoritas, recentes deste aparelho e as pastas da raiz.
- **Pastas:** grade ou lista, filtro por tipo, ordenação, pular para a letra, marcar itens e ações (favoritas e link de compartilhamento com QR code). O Modo TV não renomeia, move nem exclui: isso fica no Explorer.
- **Fotos:** zoom com mapa da posição, girar e apresentação (3, 5 ou 10 segundos por foto, em **Locais**).
- **Vídeos:** legendas `.srt` e `.vtt` com o mesmo nome do vídeo (por exemplo `Filme.srt` ou `Filme.pt-BR.srt`), e o ponto onde parou fica guardado para continuar depois, em qualquer aparelho. O próximo vídeo da pasta começa sozinho.
- **Músicas:** a pasta vira uma fila que continua tocando pelas outras telas, com as teclas de mídia do teclado e do controle remoto.
- **PDF e textos:** página a página com zoom; textos e código com números de linha (até 2 MB).
- **Busca:** teclado na tela ou o do computador, na pasta atual ou em tudo, sem diferença de acentos.

| Ação | Teclado / controle remoto | Controle de videogame |
|---|---|---|
| Mover o cursor | Setas | Direcional ou analógico |
| Abrir / confirmar | Enter | A |
| Voltar | Backspace (Voltar no controle remoto) | B |
| Voltar ao Início | Backspace segurado | B segurado |
| Ações do item | Enter segurado | Y |
| Marcar | Espaço | X |
| Locais e Buscar | M e / | Start e Select |
| Item anterior / próximo, tipo mostrado na pasta | [ e ] | LB e RB |
| Zoom | + e − | LT e RT |
| Pausar / tocar | Enter, Espaço ou Play/Pause | A ou X |

O mouse também funciona: mover leva o cursor, o clique abre e o botão direito abre as ações. A tecla **?** mostra todos os atalhos.

**Requisitos e dados:**
- As miniaturas de fotos usam a extensão **GD** do PHP (já vem na imagem Docker). As de vídeos precisam do **ffmpeg**: no Docker, construa com `WITH_FFMPEG=1` no `.env`; fora dele, o ffmpeg é encontrado no `PATH` ou em `FFMPEG_PATH` no `.env`. Sem eles, aparecem ícones no lugar.
- As miniaturas ficam em `data/thumbs` (até cerca de 300 MB; as mais antigas saem sozinhas). O ponto de cada vídeo fica em `data/tv_state.json`, por usuário e workspace.
- O leitor de PDF (PDF.js) é carregado da internet (cdnjs) quando um PDF abre.
- Na TV, use o navegador da própria TV (LG webOS 22 ou Samsung Tizen 6.5 em diante, de 2021–2022 para cá) ou um computador ligado nela. Alguns navegadores só entram em tela cheia depois de um clique ou de Enter na tela de entrada; F11 também funciona.

## 🛠️ Instalação

### Instalação Padrão
1. Faça o download da última *release* na [página de lançamentos](https://github.com/laraantunes/kodewebexplorer/releases) (ou clone o repositório).
2. Extraia os arquivos no diretório do seu servidor web (ex: Apache, Nginx) que tenha suporte a PHP (recomendado PHP 8.0+).
3. Acesse o diretório no navegador (ex: `http://localhost/kodeweb-explorer`).
4. Na primeira execução, crie o seu usuário mestre de acesso. Fora do próprio servidor (hospedagem, rede local, Docker), a página pede o **código de instalação**, gravado em `data/setup-code.php`: abra o arquivo no servidor e copie o código.

### Rodando com Docker (Recomendado)
O KodeWeb Explorer já está preparado para rodar perfeitamente em container Docker:
1. Abra o terminal na raiz do projeto.
2. Execute o comando:
   ```bash
   docker-compose up -d --build
   ```
3. Acesse via `http://localhost:8082`.
4. **Acessando arquivos locais:** O arquivo `docker-compose.yml` utiliza a variável `KODEWEB_DOCKER_WORKSPACE_ROOT` definida no arquivo `.env` para saber qual pasta do seu computador ele deve exibir dentro da pasta `/workspace` do container. Edite o arquivo `.env` para apontar para a sua pasta ou unidade (ex: `KODEWEB_DOCKER_WORKSPACE_ROOT="D:\"`).

## 🔒 Segurança

Sempre proteja o seu acesso! Como a ferramenta gerencia arquivos do servidor hospedeiro, mantenha sua senha forte e evite expor o KodeWeb Explorer publicamente sem proteções extras caso esteja rodando em um servidor real.

- **Terminal**: em **Opções › Ambiente**, escolha se ele fica ligado em todos os acessos, somente no próprio servidor ou desligado.
- **Limite de login**: 5 tentativas por endereço a cada 15 minutos. Atrás de um proxy ou túnel no mesmo computador (Tailscale Serve, cloudflared, ngrok), vale o endereço real de quem acessa. Para um proxy em outro endereço, como no Docker, informe `TRUSTED_PROXIES` no `.env`.

## ⚙️ Variáveis de ambiente

São opcionais e definidas no servidor web ou no serviço, não no `.env`:

| Variável | Uso |
|---|---|
| `KODEWEB_EXPLORER_DATA_DIR` | Pasta dos dados, fora da pasta do aplicativo. O `.env` e o `.key` também passam a ficar nela. Em uma instalação existente, mova antes o conteúdo de `data/`, o `.env` e o `.key` para a pasta nova. |
| `KODEWEB_EXPLORER_TERMINAL` | `on`, `local` ou `off`. Tem prioridade sobre as Opções e não pode ser alterada por elas. |

## 📄 Licença

Criado e mantido por [Laralabs](https://laralabs.dev).
