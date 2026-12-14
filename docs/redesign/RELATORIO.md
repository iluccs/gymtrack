# Redesign GymTrack: relatório

Branch: `redesign/gymtrack-ios`. Nada foi enviado ao GitHub, mesclado na `main` ou publicado na Vercel.

## 1. O que mudou

### Identidade
- Nome comercial **RepLog → GymTrack**: título, manifesto, `apple-mobile-web-app-title`, login, Ajustes, README e nomes dos arquivos de backup exportados (`gymtrack-backup-AAAA-MM-DD.json`).
- Slogan "Track your progress." aparece só no login e no manifesto.
- Símbolo original: linha ascendente laranja (#FF7825) com ponto final, sobre grafite (#1B1D21), sem halteres, gradientes, sombras ou 3D.
- Logotipo: "Gym" acompanha a cor do texto do tema e "Track" é sempre laranja, em Sora Bold.
- Arquivos da marca:
  - `docs/brand/gymtrack-symbol.svg`
  - `docs/brand/gymtrack-wordmark-dark.svg`
  - `docs/brand/gymtrack-wordmark-light.svg`
  - componente `src/components/Logo.tsx`
- Ícones da PWA regenerados, todos opacos, sem cantos transparentes:
  - `favicon.svg`
  - `apple-touch-icon.png` (180)
  - `pwa-192.png`
  - `pwa-512.png`
  - `pwa-maskable-512.png` (símbolo dentro da zona segura)
- `theme_color` e `background_color` passam a ser #101113.

### Design system
- **Tokens semânticos** como variáveis CSS (`src/index.css`) ligadas ao Tailwind (`tailwind.config.js`):
  - superfícies: `canvas`, `surface`, `elevated`, `line`
  - texto: `fg`, `muted`, `subtle`
  - marca: `brand` (`brand-text`, `brand-on`)
  - estados: `success`, `warning`, `danger`, `focus`
- **Paletas** escura e clara exatamente como especificado.
  - No tema claro, o texto laranja usa um tom mais escuro (`brand-text` = #C2410C) para passar em contraste AA.
- **Os aliases antigos `ink-*`** foram mantidos e apontam para os novos tokens, para nenhuma tela ficar sem cor.
- **Tipografia:**
  - Sora (600/700) para títulos e Inter Variable para a interface, empacotadas localmente via `@fontsource` (WOFF2 no precache do service worker, funcionam offline).
  - Números tabulares (`.tnum`).
  - Escala tipográfica `caption → hero`.
  - Campos com no mínimo 16px.
- **Raios:** campos 10, botões 12, cartões 16, sheets 24.
- **Componentes base** (`src/components/ui.tsx`) com as mesmas exportações, props, roles e rótulos de antes, mais:
  - `Segmented` (controle segmentado)
  - `SegmentBar` (progresso segmentado)
  - `ListRow` (lista agrupada)
  - `ActionMenu` (menu ⋯ como folha inferior)
  - `Skeleton`
- **Acessibilidade:**
  - `Sheet`, `ActionMenu` e o diálogo de confirmação viraram diálogos modais acessíveis: foco preso, Esc fecha e o foco volta ao elemento de origem.
  - `CheckBox` agora é quadrado, verde com check ao concluir, com área de toque de 44px.

### Telas
- **Hoje**
  - Cabeçalho: logo, status de sincronização (só aparece se houver algo a saber) e ajustes.
  - Saudação: data e "Olá, {nome}.".
  - Semana com estados combináveis: concluído = verde com check; em andamento = laranja com ponto; pendente = neutro; descanso = discreto; selecionado = anel laranja; hoje = rótulo laranja. A seleção não esconde a conclusão.
  - Meta: "X de Y treinos concluídos" com barra segmentada.
  - Cartão do treino: progresso segmentado por exercício e botão "Iniciar/Continuar treino".
  - Lista numerada "01 Nome" com prescrição, grupo, descanso e última carga, divisores, check quadrado sem riscado e destaque do próximo pendente.
  - Tocar na linha abre a execução; tocar na caixa conclui sem abrir. Opção de ocultar concluídos.
- **Execução** (`src/components/ExerciseScreen.tsx`, nova)
  - Tela quase cheia; a barra de navegação sai de cena sem perder estado.
  - Cabeçalho: voltar, treino, "Exercício 02 de 05", progresso da sessão e menu ⋯.
  - Metadados em texto; histórico rápido só com dados reais ("Primeiro registro" quando não há); carga indicada "por halter" ou "por lado".
  - Tabela compacta Série / Kg / Reps / Feito.
  - Seção "Detalhes" expansível com RIR por série, dificuldade (controle segmentado com os mesmos valores internos) e observações.
  - Menu ⋯: histórico completo, adicionar série, remover última série (confirma se já feita), remover exercício (confirma).
  - Ação fixa inferior contextual: concluir série N, concluir exercício, próximo exercício ou finalizar treino. Respeita a área segura.
- **Cronômetro de descanso**
  - Barra compacta com anel: laranja contando, verde ao terminar.
  - Vista expandida com anel grande e números de 64px.
  - Mantém ±15 s, pausar, retomar e fechar; a lógica de timestamps não mudou.
  - Fica acima da navegação ou da ação fixa e não cobre os campos.
- **Evolução**
  - Período por controle segmentado.
  - Métricas: treinos, consistência (concluídos ÷ meta), volume e sequência de semanas (movida da Home).
  - Grupos prioritários do perfil com barra de séries registradas × planejadas (pela ficha ativa).
  - Gráficos com cores dos tokens: treinos concluídos em verde, carga e volume em laranja.
  - Sem tendências inventadas.
- **Histórico:** calendário com estados por cor e forma, rótulos acessíveis por dia, lista compacta, editar e excluir preservados.
- **Treinos:** biblioteca "A, B, C", menu ⋯ da ficha (renomear, importar/atualizar, arquivar), outras fichas em lista. Todas as ações mantidas: criar, editar, duplicar, reordenar, arquivar, importar, substituir e excluir.
- **Importação:** opções de modo como `radio` acessível; importadores intactos.
- **Ajustes:** listas agrupadas estilo iOS: Perfil, Preferências de treino, Aparência (Escuro/Claro), Cronômetro, Dados e sincronização, Backup e restauração, Instalar no iPhone e Conta (ação destrutiva separada, só com nuvem).
- **Login:** logo, slogan, e-mail, senha, Entrar e erro discreto (`role="alert"`). Mesmo método de autenticação (`signInWithPassword`).
- **Carregamento:** símbolo e skeletons no lugar de "Carregando…".
- **Resumo do treino:** "Treino concluído" com check verde, duração, exercícios, séries, volume, aeróbico e recordes. Sem emoji e sem frase motivacional.
- **Barra de navegação:** Hoje / Treinos / Histórico / Evolução / Ajustes. A aba ativa usa ícone e texto laranjas com um traço discreto, sem pílulas. Os ids de hash (`#inicio`…) foram mantidos.

### iPhone / PWA
- `viewport-fit=cover` mantido.
- `maximum-scale=1` removido: o zoom por pinça volta a funcionar.
- Áreas seguras em cabeçalhos, navegação, sheets, ação fixa e cronômetro; unidades `dvh`.
- Animações entre 120 e 240 ms, desligadas com `prefers-reduced-motion`.
- Vibração só onde existe `navigator.vibrate` e se a opção estiver ligada.
- Status de sincronização com estados reais apenas (offline, pendente, erro, sincronizando). Sincronizado não mostra nada; não há toasts constantes.

## 2. O que NÃO mudou (preservação de dados)

| Item | Valor mantido |
|---|---|
| Banco IndexedDB | `replog` (classe Dexie e versões inalteradas; nenhuma migração nova) |
| localStorage | `replog-theme`, `replog-timer` |
| Supabase | tabela `replog_records`, configuração de autenticação, lógica de sync |
| Backup | `app: 'RepLog'` no JSON (backups antigos continuam restauráveis) |
| PWA | origem, `start_url: '/'`, `scope: '/'`, sem `id` novo |
| Estrutura de dados | `types.ts`, `repo.ts`, `db.ts`, `sync.ts`, `backup.ts` sem alterações nesta etapa |

Nenhum dado fictício entra no app. Os dados de demonstração dos testes visuais (`tests/visual/seed.ts`) só existem no navegador isolado do Playwright.

## 3. Testes executados (resultados reais)

| Suíte | Resultado |
|---|---|
| `tsc` (via `npm run build`) | sem erros |
| Vitest (unitários) | 40/40 |
| Build de produção | ok (precache com 30 entradas, fontes incluídas) |
| Playwright e2e (Chrome) | 5/5: importar JSON e prescrição; fluxo completo de 1 a 12 (importar, treinar, cargas por série, conclusão automática, progresso, finalizar, recarregar sem perder dados, retomar, histórico, editar ficha sem afetar histórico, nova semana); 13 (offline com service worker); 15 (exportar backup, apagar o IndexedDB, restaurar); Evolução |
| Visual + overflow horizontal (Chromium) | 9/9 larguras: 320, 375, 390, 393, 402, 430, 440, 768, 1280 |
| Visual + overflow horizontal (WebKit/Safari engine, perfil iPhone 15) | 3/3 larguras: 320, 390, 430 |

Ajustes nos testes e2e, todos por mudança intencional de interface:
- aba "Início" → "Hoje";
- contador semanal "1/5" → "1 de 5";
- o período "Tudo" passou a ser `radio`;
- um clique em "Voltar" para sair da tela de execução antes de marcar exercícios na lista.

Também foram adicionados 2 exercícios de força ao treino C da ficha de exemplo (contagens do teste unitário atualizadas).

Erros encontrados e corrigidos durante a verificação:
- cronômetro de prancha gravava o tempo em duas escritas (a segunda sobrescrevia a primeira), virou uma só;
- rótulo do ícone de concluído entrava no nome acessível do botão do exercício no Histórico;
- "Em andamento" quebrava linha no cartão;
- último treino quebrava mal no histórico rápido (agora "18 kg × 12, 12, 11");
- separador "·" sobrando no status de sync;
- contagem "4 sessões" quebrando linha.

## 4. Antes × depois

Screenshots em `docs/redesign/before/` e `docs/redesign/after/` (390px versionados; as demais larguras ficam locais e ignoradas pelo git, ~27 MB). Arquivos:
- `01-hoje`
- `02-exercicio`
- `03-descanso`
- `04-treinos`
- `05-historico`
- `06-evolucao`
- `07-ajustes`
- `08-importar`
- `09-hoje-claro`, `10-exercicio-claro` (tema claro, só depois)

Em screenshots de página inteira, a barra de navegação e o cronômetro (fixos) aparecem no meio da imagem: é efeito da captura, não sobreposição real.

## 5. O que precisa de um iPhone físico

Não verificado aqui (WebKit no Playwright não reproduz isto):
- áreas seguras reais (notch/Dynamic Island, home indicator) no modo standalone;
- teclado virtual sobre os campos da tabela de séries;
- áudio do cronômetro após desbloqueio;
- comportamento com a tela bloqueada;
- atualização do ícone na Tela de Início (o iOS guarda o ícone antigo em cache);
- toque/rolagem com o polegar.

## 6. Avaliar localmente

```powershell
npm install
npm run build
npm run preview
```

Abra `http://localhost:4173`. Em modo local (sem `.env`) o app usa só o IndexedDB do navegador de teste. Para ver no iPhone pela rede local: `npm run preview -- --host` e acesse pelo IP do computador. Fora de `localhost`, o service worker exige HTTPS, então o modo offline não vale nesse teste.

## 7. Atualizar a PWA instalada (depois de publicar)

1. Antes de tudo, em Ajustes › Backup e restauração, **exporte um backup** e confirme que o arquivo abriu e tem as sessões.
2. Publique (merge na `main` → deploy da Vercel). O `registerType: 'autoUpdate'` troca o service worker na próxima abertura; feche e reabra o app duas vezes.
3. Os dados ficam: mesma origem, mesmo banco `replog`, mesmo escopo da PWA.
4. O ícone e o nome na Tela de Início podem continuar os antigos por cache do iOS. Só depois de confirmar o backup válido, se quiser o ícone novo, remova o atalho e adicione de novo pelo Safari. Com Supabase configurado, os dados voltam após o login; sem nuvem, restaure o backup.
