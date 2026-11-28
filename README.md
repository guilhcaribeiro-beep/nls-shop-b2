# NLS Shop (NerdLoot Store)

A entrega B2 reúne o [guia de implantação](ENTREGA.md) e as [evidências da execução](evidencias/).

Marketplace de ativos digitais de jogos (contas, moedas, skins e serviços) com frontend do time + backend Node/Express + SQLite.

## Como rodar

```bash
cd backend
npm install
npm start
```

Abra: **http://localhost:3847**

## Contas demo

Todas usam a senha `123456`. Para voltar ao estado inicial da demonstração: `cd backend && npm run reset`.

| E-mail | Perfil |
|--------|--------|
| `comprador@email.com` | Comprador com saldo, carrinho, favoritos e pedidos em todos os estados |
| `admin@email.com` | Vendedor LuisGuga, com uma venda aguardando entrega e uma pergunta sem resposta |
| `admin@nls.com` | Admin, com uma disputa aberta para mediar |
| `choko@email.com`, `caiu@email.com`, `guizin@email.com`, `davi@email.com`, `joao@email.com` | Outros vendedores |

## Organização

- `backend/app.js` monta o Express e conecta as rotas de `backend/routes/`.
- `backend/db.js` cria as tabelas, aplica as migrações e prepara os dados de demonstração.
- `backend/services/` concentra as regras compartilhadas: ciclo do pedido e liberação (`retention.js`), notificações, presença online, cupons, descontos e avaliações.
- `backend/lib/` reúne validações e a formatação das respostas.
- `frontend/theme.css` define o tema único; `frontend/layout.js` injeta o mesmo cabeçalho e rodapé em todas as páginas; `frontend/api.js` expõe o objeto `NLS` (sessão, requisições, modais, cartão de produto).
- Cada página tem seu HTML, CSS e JS com o mesmo nome.

## Páginas

| Página | Função |
|--------|--------|
| `home.html` | Busca, jogos, oferta relâmpago, mais vendidos, entrega automática e avaliações |
| `busca.html` | Listagem com filtros por jogo, categoria, preço e entrega, ordenação e paginação |
| `produto.html` | Anúncio com compra imediata, carrinho, perguntas, avaliações e dados do vendedor |
| `vendedor.html` | Perfil público do vendedor |
| `shop.html` | Carrinho e fechamento do pedido |
| `pedidos.html` / `pedido.html` | Compras e vendas, linha do tempo, prazos, entrega, confirmação, disputa, cancelamento e avaliação |
| `chat.html` | Conversa de cada pedido |
| `transacoes.html` | Carteira, extrato, recarga e saque |
| `conta.html` | Perfil, reputação, tema, segurança e notificações |
| `menu/anuncio.html` | Painel do vendedor |
| `admin.html` | Visão geral e mediação de disputas |
| `ajuda.html` | Como funciona, prazos, taxas, disputas e termos |

## Regras do marketplace

- Anunciar é grátis; a taxa de 10% é descontada do vendedor na venda.
- O pagamento fica retido. O vendedor tem 48 horas para entregar no chat do pedido; anúncios com entrega automática são entregues no momento do pagamento.
- Depois da entrega, o comprador confirma e o valor é liberado na hora. Sem confirmação, a liberação é automática em 4 dias (moeda, item e skin) ou 7 dias (conta e serviço).
- Até a liberação, o comprador pode abrir um problema. O valor fica bloqueado até o admin reembolsar o comprador ou liberar ao vendedor.
- Se o prazo de entrega vencer, o comprador pode cancelar e recebe o valor de volta no saldo.
- Avaliações só podem ser feitas depois da compra concluída, uma vez por item, e atualizam a nota do anúncio e do vendedor.

O protótipo não movimenta dinheiro real. Pagamentos, recarga, saque, recuperação de senha, troca de e-mail e verificação de conta são simulações.

## Segurança e execução

Cadastro e troca de senha exigem pelo menos oito caracteres, letra maiúscula, número e caractere especial, com limite de 72 bytes em UTF-8. As contas demo existentes continuam aceitando a senha antiga no login. A troca de senha invalida as sessões anteriores e exige novo login.

Os textos recebidos da API são escapados antes de entrar no HTML. O servidor valida os dados e verifica as permissões de edição, acesso às conversas e publicação de avaliações. Há limite de tentativas de login, respostas de erro em JSON e cabeçalhos de proteção.

As variáveis são lidas do ambiente do processo. `PORT` define a porta; `NLS_DB_PATH` permite usar um banco separado; `CORS_ORIGIN` aceita uma lista de origens separadas por vírgula. Para a demonstração, sirva o frontend pelo próprio backend.

Sem `JWT_SECRET` no ambiente local, o servidor gera um segredo aleatório na inicialização; reiniciar o servidor exige novo login. Um arquivo `.env` sozinho não é carregado automaticamente por `npm start`.

Com `NODE_ENV=production`, é obrigatório definir `JWT_SECRET` com pelo menos 32 caracteres e não são criadas contas demo. Use um segredo aleatório e um banco separado dos dados de demonstração. O modo de produção não transforma os pagamentos simulados em uma integração real.

## Testes

```bash
cd backend
npm test
cd ..
node --test frontend/tests/*.test.js
```

Os testes automatizados usam dados isolados. O diagnóstico de 08/09 em `RELATORIO_TESTES_SENHAS.md` foi preservado como registro daquela data.

## Documentação

[Atualização técnica](docs/ATUALIZACAO_TECNICA.md), [testes](docs/TESTES.md), [roteiro da apresentação](docs/ROTEIRO_APRESENTACAO.md) e [histórico de melhorias](docs/HISTORICO_DE_MELHORIAS.md).
