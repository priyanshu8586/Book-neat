import type { ErrorRequestHandler, RequestHandler } from 'express'
import multer from 'multer'
import { ZodError } from 'zod'
import { isProd } from '../config/env.js'
import { HttpError } from '../lib/errors.js'

export const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json({ error: { code: 'not_found', message: 'Route not found.' } })
}

// Never leaks stack traces, SQL or internal messages. Unknown errors become a generic 500.
export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message } })
    return
  }
  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: 'validation_failed',
        message: 'Some fields are invalid.',
        fields: err.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
      },
    })
    return
  }
  if (err instanceof multer.MulterError) {
    const tooBig = err.code === 'LIMIT_FILE_SIZE'
    res.status(tooBig ? 413 : 400).json({
      error: { code: tooBig ? 'file_too_large' : 'upload_error', message: tooBig ? 'That file is too large.' : 'Upload failed.' },
    })
    return
  }
  if (typeof err === 'object' && err && 'type' in err && err.type === 'entity.parse.failed') {
    res.status(400).json({ error: { code: 'bad_json', message: 'Request body is not valid JSON.' } })
    return
  }
  if (typeof err === 'object' && err && 'type' in err && err.type === 'entity.too.large') {
    res.status(413).json({ error: { code: 'payload_too_large', message: 'Request body is too large.' } })
    return
  }

  // Log server-side (no request bodies, no tokens) and return a generic message.
  console.error(`[${req.method} ${req.path}]`, isProd ? (err as Error)?.message : err)
  res.status(500).json({ error: { code: 'server_error', message: 'Something went wrong on our side.' } })
}
