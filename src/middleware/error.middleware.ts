import type { ErrorRequestHandler } from 'express';
import { ApiError } from '../utils/errors.js';
export const errorMiddleware: ErrorRequestHandler = (error: unknown, _request, response, _next) => {
  if (error instanceof ApiError) {
    response
      .status(error.status)
      .json({ error: { message: error.message, details: error.details } });
    return;
  }
  if (error instanceof SyntaxError && 'body' in error) {
    response.status(400).json({ error: { message: 'Request body is not valid JSON.' } });
    return;
  }
  if (
    typeof error === 'object' &&
    error !== null &&
    'type' in error &&
    error.type === 'entity.too.large'
  ) {
    response.status(413).json({ error: { message: 'Request body exceeds 32 KB.' } });
    return;
  }
  console.error('Unexpected API error:', error);
  response.status(500).json({ error: { message: 'An unexpected server error occurred.' } });
};
