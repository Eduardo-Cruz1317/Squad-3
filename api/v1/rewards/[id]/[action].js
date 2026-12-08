
const validateModule = require("../../../../src/serverless/rewards/reward-validation.handler.js");
const redeemModule = require("../../../../src/serverless/rewards/reward-redemption.handler.js");


function resolveHandler(moduleValue, name) {
  const candidates = [
    moduleValue,
    moduleValue && moduleValue.default,
    moduleValue && moduleValue.handler,
    moduleValue && moduleValue.default && moduleValue.default.default,
    moduleValue && moduleValue.default && moduleValue.default.handler,
  ];

  const handler = candidates.find(
    (candidate) => typeof candidate === 'function'
  );

  if (!handler) {
    throw new TypeError(
      'O handler da operação "' + name + '" não exporta uma função válida.'
    );
  }

  return handler;
}

function getAction(req) {
  const queryAction = req && req.query
    ? req.query.action
    : undefined;

  const action = Array.isArray(queryAction)
    ? queryAction[0]
    : queryAction;

  if (action) {
    return String(action);
  }

  const pathname = new URL(
    (req && req.url) || '/',
    'http://localhost'
  ).pathname;

  return pathname.split('/').filter(Boolean).pop();
}


const validateHandler = resolveHandler(validateModule, 'validate');
const redeemHandler = resolveHandler(redeemModule, 'redeem');

module.exports = async function handler(req, res) {
  const action = getAction(req);

  if (action === 'validate') {
    return validateHandler(req, res);
  }

  if (action === 'redeem') {
    return redeemHandler(req, res);
  }

  return res.status(404).json({
    error: 'Ação de recompensa não encontrada.',
  });
};
