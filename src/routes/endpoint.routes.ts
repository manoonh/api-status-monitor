import { Router } from 'express';
import { EndpointController } from '../controllers/endpoint.controller.js';
import { validateEndpoint } from '../middleware/validation.middleware.js';
export function endpointRoutes(controller: EndpointController) {
  const router = Router();
  router.get('/', controller.list);
  router.post('/', validateEndpoint, controller.create);
  router.get('/:id', controller.get);
  router.put('/:id', validateEndpoint, controller.update);
  router.delete('/:id', controller.delete);
  router.post('/:id/check', controller.check);
  return router;
}
