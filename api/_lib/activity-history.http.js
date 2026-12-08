'use strict';

// Adaptador HTTP para o histórico de atividades.
// Utilizado pela API Vercel e pelo servidor local.

let routePromise;

function getRoute() {
  routePromise ??= import('../../src/presentation/http/activity-history-route.js')
    .then((module) => module.createActivityHistoryRoute())
    .catch((error) => {
      routePromise = undefined;
      throw error;
    });

  return routePromise;
}

function send(res, { status, headers = {}, body }) {
  const payload = JSON.stringify(body);

  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Length', Buffer.byteLength(payload));

  for (const [name, value] of Object.entries(headers)) {
    res.setHeader(name, value);
  }

  return res.end(payload);
}

async function run(res, handle) {
  try {
    const route = await getRoute();
    return send(res, await handle(route));
  } catch (error) {
    console.error('Questify activity history adapter failed:', error);

    return send(res, {
      status: 500,
      body: {
        code: 'INTERNAL_ERROR',
        message: 'Erro interno do servidor.',
      },
    });
  }
}

function createInput(req) {
  return {
    method: req.method,
    headers: req.headers,
  };
}

/** GET /api/v1/activity-history */
exports.activityHistory = (req, res) =>
  run(res, (route) => route.getHistory(createInput(req)));
