<div align="center">
  <img src="../../apps/web/public/logo.svg" width="72" height="72" alt="KeepXClean Logo" />
  <h1>KeepXClean</h1>
  <p><strong>Extensão local-first de alto sinal para filtrar timeline e respostas no X (Twitter)</strong></p>

  <p>
    <a href="https://chromewebstore.google.com/detail/keepxclean/plngcinmibjmkjjpfjemhfabjfjjkhhd"><img src="https://img.shields.io/badge/Chrome_Web_Store-Adicionar_ao_Chrome-13865F?style=flat-square&logo=googlechrome&logoColor=white" alt="Chrome Web Store" /></a>
    <a href="https://keepxclean.com/?lang=pt"><img src="https://img.shields.io/badge/Website-keepxclean.com-0F1419?style=flat-square" alt="Website" /></a>
    <a href="https://x.com/linheitu"><img src="https://img.shields.io/badge/X-%40linheitu-000000?style=flat-square&logo=x&logoColor=white" alt="X @linheitu" /></a>
    <a href="https://30s.to/@linmo"><img src="https://img.shields.io/badge/30s.to-%40linmo-13865F?style=flat-square" alt="30s.to/@linmo" /></a>
    <a href="../../LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue?style=flat-square" alt="MIT License" /></a>
    <a href="https://github.com/KeepXClean/keepxclean/actions/workflows/deploy.yml"><img src="https://github.com/KeepXClean/keepxclean/actions/workflows/deploy.yml/badge.svg" alt="CI & Auto Deploy" /></a>
  </p>

  <p>
    <a href="../../README.md">English</a> ·
    <a href="./README.zh-CN.md">简体中文</a> ·
    <a href="./README.zh-TW.md">繁體中文</a> ·
    <a href="./README.ja.md">日本語</a> ·
    <a href="./README.ko.md">한국어</a> ·
    <a href="./README.es.md">Español</a> ·
    <strong>Português</strong> ·
    <a href="./README.fr.md">Français</a> ·
    <a href="./README.de.md">Deutsch</a> ·
    <a href="./README.ru.md">Русский</a>
  </p>
</div>

---

**KeepXClean** processa localmente o fluxo GraphQL do X (`x.com`) em menos de **1 ms** — unindo bloqueio de spam, bots e impostores, **Post X-Ray com radar local de sinais 48h**, e **Quick Peek com botão direito + vídeo flutuante Split-Theatre em 0ms**, mantendo apenas 2 permissões (`storage` + `alarms`).

<div align="center">

<a href="https://keepxclean.com/?lang=pt#video">
    <img src="../assets/keepxclean-demo.gif" width="840" alt="GIF de demonstração do KeepXClean v0.7: Quick Peek com botão direito, vídeo flutuante 0ms e modo Split-Theatre" />
  </a>
  <p><a href="https://keepxclean.com/?lang=pt#video"><strong>▶ Assistir ao vídeo promocional completo de 42 segundos em keepxclean.com</strong></a></p>

</div>

## Destaques

- **Quick Peek 2.5 — Cockpit Completo para X, Exportação `.md`, Escudo AI-Slop e Limpeza UI (`v0.8.0` – `v0.9.0`)**: Ações nativas do X (Responder, Repostar, Curtir, Salvar, Citar, Seguir), navegação contínua `J`/`K` e leitor completo de X Articles, além de **Notas da Comunidade** (com veto automático no Radar de Sinais), enquetes e cartões de link sem consultas extras. Traz velocidade `0.75×–2×`, atalhos de tecla única (`L/B/T/R/C/S/W/M/F/?`), download `.md` com YAML Frontmatter e resumo 48h, bloqueio local de respostas genéricas de IA (ativado no modo Estrito) e limpeza opcional da barra lateral, aba Seguindo padrão e reposts puros.
- **Quick Peek com Botão Direito, Vídeo Flutuante `0.0ms` e Split-Theatre (`v0.7.0` – `v0.7.1`)**: Clique com o botão direito em qualquer post ou barra recolhida (`Shift+botão direito` mantém o menu nativo) para ver o post completo, Lightbox 4K original, respostas purificadas e copiar a thread em 1 clique sem perder o scroll. Ao rolar pelas respostas, o mesmo `<video>` flutua sem interrupção (`0.0ms`) à esquerda com expansão **Split-Theatre** em altura total, tela cheia, fechamento rápido com botão direito em mídia e proteção de mudo/cliques no feed.
- **Post X-Ray por Clique, Radar Local de Sinais 48h e Limpeza GraphQL (`v0.6.0` – `v0.7.0`)**: Mantém posts comuns com `0px` (`signals_only` por padrão) destacando `🚀 Rising Hit`, `💎 High-Save` e `🎯 High views · Low replies` com métricas de velocidade/salvos, alertas de links de afiliado `?ref=`, checagem de país/renomeações e cofre local de 48h. Também bloqueia bots `< 5s`, copypasta entre fios, remove `"Discover more"` / `"Quem seguir"` / banners Premium e convive perfeitamente com o **uBlock Origin Lite**.
- **Motor Determinístico Local (`< 1ms`) e Autoverificação de Análise**: Avalia em memória as respostas GraphQL já entregues pelo X ao navegador com zero novas permissões (`storage` + `alarms`), zero login e autoverificação local de saúde GraphQL (resumo diagnóstico sem dados sensíveis, recuperação automática e zero telemetria).
- **HUD Raio-X, Radar Global Anti-Impostores e Precisão (`v0.5.0`)**: Traz **HUD Raio-X no HoverCard** sem requisições extras, histórico local de trocas de `@handle`, **radar global anti-personificação** (homóglifos + `dHash` de avatar de 64 bits + isenção para paródias declaradas) e **caderno privado de tags em 2 s**, além de bloquear **fazendas Blue pessoais de poucos seguidores**, **respostas duplicadas**, **proteção de threads/sub-respostas**, **janela Snowflake pelo horário real**, **proteção oficial do `@grok` e contas institucionais**, **citações comentadas (`QT`)**, **`crowdBlock` antifraude**, **X Cards**, **pacotes em 10 idiomas (45 regras)**, **`+ palavra de exceção` direta** e **silenciamento temporário (`24h` / `7d` / `30d`)**.
- **7 Modos por Cena (`Para você`, `Seguindo`, `Listas`, `Comunidades`, `Explorar`, `Respostas`, `Busca`) + Modos Seguros em Itens Salvos e Notificações**: Modos independentes por cena, correção de `/quotes`, Itens salvos e Notificações protegidos (remove apenas anúncios) e ações diretas na barra recolhida.
- **Simulador Local, Sincronização X em 3 Modos, Estatísticas e Sincronização Opcional**: **Simulador local de regras em `< 1ms`**, filtro de **possíveis falsos positivos**, **sincronização X em 3 modos (`Somente local` / `Silenciar no X` / `Bloquear no X`)**, **relatório PNG local via Canvas 2D** (zero PII), **janela de desfazer de 4,5 s** e **`chrome.storage.sync` opcional** (desativada por padrão).
- **10 Idiomas Nativos e Chrome / Firefox MV3**: Português, inglês, chinês (simplificado/tradicional), japonês, coreano, espanhol, francês, alemão e russo.

## Instalação

### Opção 1: Chrome Web Store (Recomendado)

Instale em 1 clique pela [**Chrome Web Store**](https://chromewebstore.google.com/detail/keepxclean/plngcinmibjmkjjpfjemhfabjfjjkhhd) (compatível com Chrome, Edge, Brave, Arc e navegadores Chromium desktop).

### Opção 2: Instalação Manual (`.zip`)

1. Baixe o arquivo `keepxcleanextension-*-chrome.zip` mais recente em [**GitHub Releases**](https://github.com/KeepXClean/keepxclean/releases/latest) e descompacte-o.
2. Abra `chrome://extensions` e ative o **Modo do desenvolvedor**.
3. Clique em **Carregar sem compactação** e selecione a pasta extraída.

## Privacidade e Segurança

- O KeepXClean não solicita senhas nem mensagens privadas. Lê cookies do X localmente para identificar a conta e executar operações solicitadas pelo usuário. Cookies de sessão e valores de autorização são usados apenas com o X, nunca enviados aos servidores do KeepXClean. Consulte a política de privacidade sobre denúncias comunitárias opcionais.
- **Padrões Opt-In e Listas Locais**: Em instalações novas, `syncNativeXBlock`, `enableCrowdReport` e a sincronização opcional (`chrome.storage.sync`) começam **desativados**; a sincronização exclui listas locais de bloqueio e registros, e o autodiagnóstico não envia telemetria nem PII.
- **Zero Telemetria**: Sem SDKs de análise de terceiros ou rastreadores de anúncios.
- Leia a [**Política de Privacidade**](https://keepxclean.com/privacy/) completa.

## Estrutura do Repositório e Desenvolvimento

```text
packages/shared/   Motor determinístico, parser GraphQL do X, pacotes públicos em 10 idiomas (45 regras), validador offline e i18n
apps/extension/    Extensão WXT (Manifest V3 — Chrome e Firefox), interface Shadow DOM, relatório Canvas 2D e tarefas de fundo
apps/server/       API Cloudflare Workers, agregação D1, cache de snapshot e CLI cloud-rules
apps/web/          Site oficial e simulador interativo (keepxclean.com)
tests/e2e/         Suíte de testes E2E e adversariais em 5 camadas
tests/browser-e2e/ Suíte E2E real da extensão MV3 no Chromium
```

Requer **Node.js ≥ 20** e **pnpm**:

```bash
pnpm install
pnpm dev:ext      # Iniciar extensão em modo de desenvolvimento
pnpm lint         # Executar ESLint em todo o workspace
pnpm typecheck    # Verificação de tipos TypeScript
pnpm test         # Executar testes unitários e de integração
pnpm test:e2e     # Executar suíte E2E de 5 camadas
pnpm build        # Build de produção
pnpm test:browser # Executar testes E2E reais no Chromium MV3
```

Consulte o histórico de versões em [CHANGELOG.md](../../CHANGELOG.md). Para auto-hospedagem e CI/CD, consulte [docs/DEPLOYMENT.md](../DEPLOYMENT.md).

## Autor e Licença

- **Autor**: X [@linheitu](https://x.com/linheitu) · [30s.to/@linmo](https://30s.to/@linmo)
- **Licença**: Distribuído sob a [Licença MIT](../../LICENSE). Projeto independente de código aberto, sem vínculo com a X Corp.
