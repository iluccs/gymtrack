# GymTrack

*Track your progress.*

Aplicativo pessoal de acompanhamento de treinos de musculação. É uma PWA pensada para o iPhone, funciona offline e faz backup na nuvem com Supabase.

- **Hoje:** semana SEG–DOM com status de cada dia, meta semanal e o treino do dia em lista numerada. Tocar num exercício abre a tela de execução (séries, histórico rápido, ação fixa inferior).
- **Registro:** carga, repetições, RIR e status de cada série; dificuldade percebida e observações. Os campos vêm pré-preenchidos com a sessão anterior e tudo é salvo automaticamente.
- **Cronômetro de descanso:** baseado em timestamps, com ±15 s, pausa e aviso sonoro. Há também cronômetro para prancha e aeróbico.
- **Importação de fichas:** PDF, TXT, CSV, JSON ou texto colado. A leitura é local, sem IA, e sempre passa por uma prévia editável.
- **Histórico:** calendário mensal, edição e exclusão de sessões, histórico por exercício.
- **Evolução:** carga por exercício, volume, frequência, séries por grupo, aeróbico, recordes e medidas corporais. Peito e glúteos aparecem em destaque. A sequência de semanas fica aqui.
- **Backup:** JSON (exportar e restaurar) e histórico completo em CSV.

## Stack

React 18 + TypeScript, Vite, Tailwind CSS, Lucide, Dexie (IndexedDB), Supabase, Recharts, PDF.js e vite-plugin-pwa. Hospedagem na Vercel.

## Estrutura

```
src/
  main.tsx, App.tsx          inicialização, login, navegação inferior
  lib/
    types.ts                 modelo de dados
    db.ts                    Dexie (IndexedDB) + marcação de pendências de sync
    repo.ts                  regras: sessões, semana, recordes, progressão
    sync.ts                  sincronização offline-first com o Supabase
    backup.ts                backup JSON / CSV
    timer.ts                 cronômetro de descanso
    dates.ts                 datas no fuso America/Sao_Paulo (semana começa na segunda)
  import/
    parser.ts, classify.ts   interpretação local de fichas
    pdf.ts                   extração de texto de PDF (PDF.js, carregado sob demanda)
  components/                cards de exercício, editor de ficha, importação, UI
  screens/                   Início, Treinos, Histórico, Evolução, Ajustes
supabase/migrations/         SQL (tabela, gatilho e políticas RLS)
tests/unit, tests/e2e        Vitest e Playwright
```

## Rodar localmente (modo local, sem Supabase)

Requer Node 20+.

```bash
npm install
npm run dev          # http://localhost:5173
```

Sem o arquivo `.env`, o app roda em **modo local**: tudo fica no IndexedDB do navegador, sem login. Dá para testar todas as funções, inclusive backup em JSON.

Para testar no iPhone pela rede local, use `npm run dev -- --host` e abra o IP do computador no Safari. O service worker e a instalação exigem HTTPS, então teste a instalação depois de publicar.

## Configurar o Supabase (nuvem e sincronização)

1. Crie um projeto em <https://supabase.com>.
2. Abra **SQL Editor › New query**, cole o conteúdo de `supabase/migrations/20261213000000_gymtrack_init.sql` e clique em **Run**. Isso cria a tabela `gymtrack_records` com RLS: cada usuário só lê e grava as próprias linhas.
3. Em **Authentication › Sign In / Providers**, desative **Allow new users to sign up**. Assim ninguém consegue se cadastrar.
4. Em **Authentication › Users › Add user**, crie o seu usuário (e-mail e senha) e marque **Auto Confirm User**.
5. Em **Project Settings › API Keys**, copie a **publishable key** (`sb_publishable_...`). A **Project URL** fica em **Project Settings › Data API** (ou no botão **Connect**).
6. Crie o `.env` a partir do exemplo:

```bash
cp .env.example .env
# preencha VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY
```

> Use apenas a chave **publishable**. Nunca coloque a secret key (`sb_secret_...`) ou a `service_role` no frontend: a segurança vem das políticas RLS. A variável antiga `VITE_SUPABASE_ANON_KEY` continua aceita.

### Como a sincronização funciona

- Toda gravação vai primeiro para o IndexedDB e o registro fica marcado como pendente. O app funciona 100% offline.
- A sincronização roda ao abrir o app, ao voltar a ficar online, ao voltar para o app, alguns segundos depois de cada alteração e a cada 60 s. Também há o botão em Ajustes.
- Primeiro o app baixa as alterações do servidor e depois envia as pendências.
- Conflitos são resolvidos por "última gravação vence" (campo `updated_at`). Uma alteração local pendente mais nova nunca é sobrescrita.
- Os IDs são UUIDs gerados no aparelho e o envio usa upsert, então reenvios não duplicam registros.
- Exclusões são lógicas (`deleted = true`) para chegarem aos outros aparelhos.
- Em outro aparelho, basta entrar com o mesmo usuário: tudo é baixado.

### Mais de um usuário

Para dar acesso a outra pessoa, crie um usuário para ela em **Authentication › Users** (o cadastro público fica desligado). Cada pessoa só vê os próprios dados, e isso é garantido pelo RLS no banco.

- Cada usuário começa com o perfil em branco e preenche o próprio perfil no primeiro acesso.
- **Sair da conta** (em Ajustes) envia as pendências e apaga os dados do aparelho. Se houver alterações que não chegaram à nuvem, o app avisa antes.
- Se outro usuário entrar num aparelho que tinha dados de outra conta, esses dados locais são apagados antes de baixar os da conta nova; nada é misturado.
- Dados criados no modo local, antes do primeiro login, são enviados para a conta que entrar primeiro.

## Adicionar uma pessoa (primeiro acesso)

1. No Supabase, **Authentication › Users › Add user › Create new user**: e-mail, uma senha provisória e **Auto Confirm User** marcado. Não use "Send invitation": o convite cria a conta sem senha.
2. Passe o e-mail e a senha provisória para a pessoa.
3. No primeiro login o app pede que ela crie a própria senha (mínimo de 8 caracteres) antes de liberar o resto. Depois, ela pode trocar a senha em Ajustes › Conta › Alterar senha.

A marca de "senha já definida" fica em `user_metadata.password_set` na própria conta. Para dispensar uma conta antiga dessa etapa: `update auth.users set raw_user_meta_data = raw_user_meta_data || '{"password_set": true}' where email = '...';`

Testes desse fluxo (Supabase simulado, nada sai para a internet): `npx playwright test -c playwright.auth.config.ts`.

## Publicar na Vercel

1. Envie o projeto para um repositório no GitHub.
2. Na Vercel: **Add New › Project**, importe o repositório. O framework (Vite) é detectado e o `vercel.json` já define build, rotas e cache do service worker.
3. Em **Settings › Environment Variables**, adicione `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY`. Sem elas, o app publicado roda em modo local.
4. Faça o deploy. Novas versões são aplicadas automaticamente na próxima abertura do app.

Pela CLI: `npm i -g vercel && vercel --prod`.

## Instalar no iPhone

1. Abra a URL da Vercel no **Safari**.
2. Toque em **Compartilhar** e depois em **Adicionar à Tela de Início**.
3. Abra pelo ícone. O app roda em tela cheia, respeita as safe areas e funciona offline.

No primeiro uso, vá em **Treinos › Importar** e carregue a sua ficha.

### Limitações do iOS/Safari (e como o app lida com elas)

- **JavaScript em segundo plano:** o iOS pausa o app quando a tela bloqueia. O cronômetro guarda o horário de término e recalcula o tempo ao voltar. Se o descanso terminou com o app fechado, ele mostra "Descanso concluído". O som só toca com o app em primeiro plano.
- **Vibração:** o Safari no iPhone não suporta `navigator.vibrate`. No Android, funciona.
- **Áudio:** o iOS só libera som depois do primeiro toque na tela. O app faz isso automaticamente. O modo silencioso do iPhone também silencia o aviso.
- **Armazenamento:** o app pede armazenamento persistente. Mesmo assim, o Safari pode apagar dados de sites que ficam muitas semanas sem uso. Por isso o backup na nuvem (ou o backup em JSON) é importante.

## Formatos de ficha aceitos

O interpretador reconhece, entre outros:

```
TREINO A - SEGUNDA - PEITO E TRÍCEPS
Supino reto com barra - 3x8-10 - descanso 90s
Crucifixo 3 séries de 12 repetições
Prancha 3x30s
Esteira 20 min
Quarta-feira: Glúteos e Posteriores
Elevação pélvica 4x8-12 descanso 2min
Obs: priorizar amplitude completa
```

- **CSV** (separador `,`, `;` ou tab), com cabeçalho contendo algumas destas colunas: `dia`, `treino`, `grupo`, `exercicio`, `series`, `repeticoes`, `descanso`, `duracao`, `tipo`, `observacoes`.
- **JSON:** `{ "nome": "...", "treinos": [{ "nome": "A", "dias": ["seg"], "exercicios": [{ "nome": "Agachamento", "series": 4, "reps": "8-12", "descanso": "2min" }] }] }`.
- **PDF:** o texto é extraído no aparelho. PDFs escaneados (imagem) não têm texto; nesse caso, cole o texto manualmente.

O que não for identificado fica em branco e aparece destacado na prévia. O app nunca inventa séries, repetições ou exercícios. Importar uma nova ficha arquiva a anterior e não mexe no histórico: cada sessão guarda uma cópia do que foi executado.

## Testes

```bash
npm test              # unitários (parser, datas, sessões, recordes, progressão, mesclagem do sync)
npm run test:e2e      # ponta a ponta no navegador (Playwright) contra o build de produção
npm run build         # build de produção (inclui checagem de tipos)
```

Os testes e2e rodam `npm run preview` e cobrem: importar ficha, identificar o treino do dia, cargas diferentes por série, conclusão automática de exercícios, barra de progresso, finalização e marcação na semana, recarregar sem perder dados, retomar treino, histórico de cargas, nova semana, edição da ficha sem afetar o histórico, uso offline e backup/restauração.

Para usar o Chrome do sistema: `CHROME_PATH=/caminho/do/chrome npm run test:e2e`. Para usar o navegador do Playwright: `npx playwright install chromium`.

Testes visuais (screenshots e checagem de overflow horizontal), em Chromium e WebKit:

```bash
npm run build
SHOT_LABEL=after SHOT_WIDTHS=320,375,390,430,768,1280 npx playwright test -c playwright.visual.config.ts
npx playwright install webkit   # uma vez, para o projeto webkit
```

As imagens vão para `docs/redesign/<SHOT_LABEL>/`. Os dados de demonstração usados nesses testes existem só no navegador de teste.

## Identidade visual

- O GymTrack copia o banco local anterior na primeira abertura na mesma origem. Backups antigos continuam válidos. Para atualizar um Supabase existente, execute somente a migração 20261214000000_gymtrack_upgrade.sql após atualizar os clientes. Não execute o script inicial em um banco existente.
- Tokens de cor, tipografia e raios em `src/index.css` e `tailwind.config.js`. Fontes Sora e Inter empacotadas localmente (funcionam offline).
- Logotipos em `docs/brand/`. Ícones PNG gerados a partir de `scripts/icon-full.svg` e `scripts/icon-maskable.svg` com `npm run icons` (usa o Chromium do Playwright; aceita `CHROME_PATH`).
