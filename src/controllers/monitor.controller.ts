import type { Request, Response } from 'express';
import { parse, historySchema } from '../middleware/validation.middleware.js';
import { MonitorService } from '../services/monitor.service.js';
export class MonitorController {
  constructor(private monitor: MonitorService) {}
  history = (request: Request, response: Response) => {
    response.json({ data: this.monitor.history(parse(historySchema, request.query)) });
  };
  stats = (request: Request, response: Response) => {
    response.json({ data: this.monitor.stats(parse(historySchema, request.query)) });
  };
}
