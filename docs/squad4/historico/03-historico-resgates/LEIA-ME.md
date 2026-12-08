# História 3 — Consultar histórico de resgate de recompensas

**Objetivo:** permitir que o estudante consulte seu próprio histórico de resgates de recompensas, identificando a recompensa adquirida, o valor de Gold utilizado e a data da operação.

**Arquivos que atendem esta história:**

- `frontend/src/components/rewards/RewardStore.jsx` — apresenta as abas Loja e Histórico e atualiza o extrato após um resgate.
- `frontend/src/services/rewards.js` — consulta `/api/v1/wallet/movements`.
- `src/persistence/repositories/rewards/gold-ledger.repository.js` — retorna os lançamentos persistidos do usuário, incluindo os débitos de resgate.
- `src/persistence/repositories/rewards/redemptions.repository.js` — persiste o snapshot da recompensa e do preço pago.
- `src/business/application/rewards/redemption.service.js` — grava o resgate, o débito e a baixa de estoque na mesma transação.

**Regras consideradas:**

- Cada estudante deve consultar somente seus próprios resgates.
- Os resgates aparecem no extrato como débitos de Gold com descrição, valor e data.
- O snapshot do nome da recompensa e do preço pago é persistido em `redemptions`.
- O valor histórico do resgate não deve ser alterado caso o preço atual da recompensa seja modificado.

**Observação:** a aba da Loja exibe o extrato de Gold. A consulta de um recibo detalhado diretamente da tabela `redemptions` não faz parte dessa aba.