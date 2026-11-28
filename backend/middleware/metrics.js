const { cpuUsage, memoryUsage } = require('node:process');

module.exports = function installMetrics(app) {
  const totals = new Map();
  app.get('/metrics', (_req, res) => {
    const cpu = cpuUsage();
    const lines = [
      '# TYPE nls_http_requests_total counter',
      ...Array.from(totals, ([status, count]) => `nls_http_requests_total{status_class="${status}"} ${count}`),
      '# TYPE nls_process_cpu_seconds_total counter',
      `nls_process_cpu_seconds_total ${(cpu.user + cpu.system) / 1e6}`,
      '# TYPE nls_process_resident_bytes gauge',
      `nls_process_resident_bytes ${memoryUsage().rss}`,
    ];
    res.set('Content-Type', 'text/plain; version=0.0.4').send(lines.join('\n') + '\n');
  });
  app.use((_req, res, next) => {
    res.once('finish', () => {
      const status = Math.floor(res.statusCode / 100) + 'xx';
      totals.set(status, (totals.get(status) || 0) + 1);
    });
    next();
  });
};
