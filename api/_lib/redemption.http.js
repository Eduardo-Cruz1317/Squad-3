'use strict';

let routePromise;

function getRoute() {
  routePromise ??= import('../../src/presentation/http/redemption-route.js')
    .then((module) => module.createRedemptionRoute())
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
  for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
  return res.end(payload);
}

exports.redeem = async (req, res, rewardId = req.query?.id) => {
  try {
    const route = await getRoute();
    return send(res, await route.redeem({
      method: req.method,
      headers: req.headers,
      rewardId,
    }));
  } catch (error) {
    console.error('Reward redemption adapter failed:', error);
    return send(res, {
      status: 500,
      body: { code: 'INTERNAL_ERROR', message: 'Erro interno do servidor.' },
    });
  }
};
