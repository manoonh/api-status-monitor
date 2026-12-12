import express from 'express';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { Repository } from './services/repository.js';
import { EndpointService } from './services/endpoint.service.js';
import { HealthCheckService } from './services/health-check.service.js';
import { MonitorService } from './services/monitor.service.js';
import { EndpointController } from './controllers/endpoint.controller.js';
import { MonitorController } from './controllers/monitor.controller.js';
import { endpointRoutes } from './routes/endpoint.routes.js';
import { monitorRoutes } from './routes/monitor.routes.js';
import { errorMiddleware } from './middleware/error.middleware.js';
import { ApiError } from './utils/errors.js';
export function createApp(
  database: DatabaseSync,
  options: {
    health?: HealthCheckService;
    maxEndpoints?: number;
    enableDemo?: boolean;
    serveClient?: boolean;
  } = {},
) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '32kb' }));
  app.use('/api', (_request, response, next) => {
    response.setHeader('Cache-Control', 'no-store');
    next();
  });
  const repository = new Repository(database),
    endpoints = new EndpointService(repository, options.maxEndpoints),
    health = options.health ?? new HealthCheckService(),
    monitor = new MonitorService(repository, endpoints, health);
  app.get('/api/health', (_request, response) => {
    response.json({ data: { status: 'ok' } });
  });
  if (options.enableDemo) {
    app.get('/api/demo/healthy', (_request, response) => {
      response.json({ status: 'ok', checkedAt: new Date().toISOString() });
    });
    app.get('/api/demo/slow', (_request, response) => {
      const timer = setTimeout(() => {
        response.json({ status: 'ok', latency: 'intentionally slow' });
      }, 800);
      response.on('close', () => clearTimeout(timer));
    });
    app.get('/api/demo/failing', (_request, response) => {
      response.status(503).json({ error: 'Intentional demo failure' });
    });
    app.get('/api/demo/intermittent', (_request, response) => {
      const down = Math.floor(Date.now() / 15000) % 2 === 1;
      response.status(down ? 503 : 200).json({ status: down ? 'unavailable' : 'ok' });
    });
    app.get('/api/demo/config', (request, response) => {
      const base = `${request.protocol}://${request.get('host')}`;
      response.json({
        data: [
          { name: 'Catalog API', url: base + '/api/demo/healthy', degradedAfterMs: 500 },
          { name: 'Search API · slow', url: base + '/api/demo/slow', degradedAfterMs: 400 },
          { name: 'Payments API · failure', url: base + '/api/demo/failing', degradedAfterMs: 500 },
          {
            name: 'Inventory API · intermittent',
            url: base + '/api/demo/intermittent',
            degradedAfterMs: 500,
          },
        ],
      });
    });
  }
  app.use('/api/endpoints', endpointRoutes(new EndpointController(endpoints, monitor)));
  app.use('/api/monitoring', monitorRoutes(new MonitorController(monitor)));
  app.use('/api', () => {
    throw new ApiError(404, 'API route not found.');
  });
  const clientPath = resolve('dist/client');
  if (options.serveClient && existsSync(clientPath)) {
    app.use(express.static(clientPath));
    app.get('/{*path}', (_request, response) => {
      response.sendFile(resolve(clientPath, 'index.html'));
    });
  }
  app.use((_request, _response, next) => next(new ApiError(404, 'Route not found.')));
  app.use(errorMiddleware);
  return { app, repository, endpoints, health, monitor };
}
