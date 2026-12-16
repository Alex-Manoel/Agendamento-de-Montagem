# Agendamento de Montagem — Valdar Rondon - PR

Site interno separado da Fila de Mensagens, só para agendar montagens de móveis.
Mesma identidade visual (preto e cinza). Sem build: HTML + CSS + JS puro,
hospedável no GitHub Pages, dados e login no Supabase (plano gratuito).

## Como funciona

- **Crediário agenda**: cria a montagem (cliente, telefone, endereço, o que montar,
  dia, horário, observação), escolhe um dos montadores e pode enviar os dados
  prontos pro WhatsApp do montador com um toque.
- **Usuário** (os 2 montadores): entra com o login dele e vê só a própria agenda
  (Hoje / Amanhã / Semana), com WhatsApp do cliente, Mapa, **Não vou conseguir**
  (avisa a loja, que remarca) e **Concluído**.
- **ADM** (Alex): vê tudo, remarca/troca montador, define cargos e telefones na aba Equipe.
- Conta nova nasce **Usuário** (montador) e já vê a própria agenda;
  o ADM promove a Crediário na aba Equipe quando precisar. A conta ADM
  não aparece na lista da Equipe.
- A primeira conta criada no projeto vira ADM automaticamente.

Login v1: e-mail + senha (sem Google, pra manter simples). Esqueci minha senha
manda link por e-mail. Em Ajustes dá pra trocar nome, telefone e senha.

## Arquivos

- `index.html`, `styles.css`, `app.js`, `favicon.svg` — o site
- `supabase-config.js` — URL + publishable key do projeto Supabase (preencher)
- `VERSION` — versão do site; cada atualização sobe o número e o `?v=N` no `index.html`
- O SQL do banco fica **fora** desta pasta (não vai pro GitHub).

## Colocar no ar (passo a passo)

1. **Supabase**: criar projeto gratuito novo chamado **Agendamento de Montagem**
   (marcar as mesmas três opções de acesso de dados do projeto da Fila).
2. **SQL**: em SQL Editor > New query, colar o schema completo e clicar em Run.
3. **Config**: copiar Project URL e publishable key (Project Settings > API)
   para `supabase-config.js`.
4. **Auth**: Authentication > Sign In / Providers > Email ligado;
   para a equipe entrar direto ao criar conta, desligar **Confirm email**.
   Em Authentication > URL Configuration, Site URL = endereço do site no GitHub Pages.
5. **GitHub**: criar repositório `agendamento-montagem`, subir estes arquivos e
   ativar Pages (Settings > Pages > branch `main`). Endereço final:
   `https://alex-manoel.github.io/agendamento-montagem/`
6. **Primeiro acesso**: Alex cria a conta primeiro (vira ADM), depois crediário e
   os 2 montadores criam as deles; Alex ajusta os cargos (Crediário/Usuário) e cadastra os telefones
   dos montadores na aba Equipe.

Segurança: a publishable key pode ficar no site (o RLS protege os dados).
Nunca colocar a secret/service_role key nem a senha do banco no site ou no GitHub.
