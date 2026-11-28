function apiNotFound(req, res, next) {
  if (req.path === '/api' || req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'Rota não encontrada.' });
  }
  next();
}

function errorHandler(error, _req, res, next) {
  if (res.headersSent) return next(error);
  let status = Number(error.status);
  if (!Number.isInteger(status) || status < 400 || status > 599) status = 500;
  if (error.type === 'entity.too.large') status = 413;
  if (error.type === 'entity.parse.failed') status = 400;
  const message = status >= 500
    ? 'Erro interno do servidor.'
    : error.type === 'entity.too.large'
      ? 'O corpo da requisição é muito grande.'
      : error.type === 'entity.parse.failed'
        ? 'JSON inválido.'
        : String(error.message || 'Não foi possível concluir a requisição.');
  if (status >= 500) console.error(error.message || error);
  res.status(status).json({ error: message });
}

module.exports = { apiNotFound, errorHandler };
