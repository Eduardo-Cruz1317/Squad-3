// Repository de histórico de Gold.
//
// Modo real:
// Consulta o histórico diretamente no ledger do PostgreSQL.
//
// Modo demonstração:
// Retorna movimentações fictícias quando GOLD_HISTORY_DEMO=true.
// Os dados de demonstração não são persistidos no banco.

const demoMovements = [
  {
    id: 1,
    description: "Quest diária concluída",
    type: "CREDIT",
    amount: 50,
    sourceEventId: "demo-event-001",
    date: "2026-11-30T14:30:00.000Z",
  },
  {
    id: 2,
    description: "Compra de item na loja",
    type: "DEBIT",
    amount: -30,
    sourceEventId: "demo-event-002",
    date: "2026-11-30T13:15:00.000Z",
  },
  {
    id: 3,
    description: "Quest semanal concluída",
    type: "CREDIT",
    amount: 120,
    sourceEventId: "demo-event-003",
    date: "2026-11-29T18:00:00.000Z",
  },
  {
    id: 4,
    description: "Compra de recompensa",
    type: "DEBIT",
    amount: -75,
    sourceEventId: "demo-event-004",
    date: "2026-11-29T15:45:00.000Z",
  },
  {
    id: 5,
    description: "Quest concluída",
    type: "CREDIT",
    amount: 40,
    sourceEventId: "demo-event-005",
    date: "2026-11-28T12:00:00.000Z",
  },
];

async function findByUserId(userId) {
  // Modo demonstração para apresentação.
  // Não acessa nem modifica o banco de dados.
  if (process.env.GOLD_HISTORY_DEMO === "true") {
    return demoMovements.map((movement) => ({
      ...movement,
      userId: Number(userId),
    }));
  }

  // Modo real: consulta o ledger oficial do PostgreSQL.
  const { goldLedgerRepository } = await import("../rewards/gold-ledger.repository.js");

  const movements = await goldLedgerRepository.findByUserId(userId, 100);

  return movements.map((movement) => {
    const amount = Number(movement.amount);
    const isDebit = movement.type === "DEBIT";

    return {
      id: movement.id,
      userId: Number(userId),
      description: movement.description ?? "Movimentação de Gold",
      type: movement.type,
      amount: isDebit ? -amount : amount,
      sourceEventId: movement.sourceEventId,
      date: new Date(movement.createdAt).toISOString(),
    };
  });
}

module.exports = {
  findByUserId,
};
