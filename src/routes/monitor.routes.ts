import { Router } from 'express';
import { MonitorController } from '../controllers/monitor.controller.js';
export function monitorRoutes(controller: MonitorController) {
  const router = Router();
  router.get('/history', controller.history);
  router.get('/stats', controller.stats);
  return router;
}
