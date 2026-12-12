import type { Request, Response } from 'express';
import { parse, idSchema } from '../middleware/validation.middleware.js';
import { EndpointService } from '../services/endpoint.service.js';
import { MonitorService } from '../services/monitor.service.js';
export class EndpointController {
  constructor(
    private service: EndpointService,
    private monitor: MonitorService,
  ) {}
  list = (_request: Request, response: Response) => {
    response.json({ data: this.service.list() });
  };
  get = (request: Request, response: Response) => {
    response.json({
      data: this.service.view(this.service.get(parse(idSchema, request.params.id))),
    });
  };
  create = (request: Request, response: Response) => {
    const endpoint = this.service.create(request.body);
    response.status(201).location(`/api/endpoints/${endpoint.id}`).json({ data: endpoint });
  };
  update = (request: Request, response: Response) => {
    response.json({ data: this.service.update(parse(idSchema, request.params.id), request.body) });
  };
  delete = (request: Request, response: Response) => {
    this.service.delete(parse(idSchema, request.params.id));
    response.status(204).end();
  };
  check = async (request: Request, response: Response) => {
    response.json({ data: await this.monitor.check(parse(idSchema, request.params.id)) });
  };
}
