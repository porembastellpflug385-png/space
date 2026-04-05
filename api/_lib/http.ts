export function readBody(req: any) {
  if (typeof req.body === 'string') {
    return JSON.parse(req.body);
  }
  return req.body ?? {};
}

export function sendJson(res: any, status: number, payload: unknown) {
  res.status(status).setHeader('content-type', 'application/json; charset=utf-8');
  res.send(JSON.stringify(payload));
}

export function allowMethods(req: any, res: any, methods: string[]) {
  if (!methods.includes(req.method)) {
    sendJson(res, 405, {
      ok: false,
      message: `Method ${req.method} not allowed.`,
      data: null,
    });
    return false;
  }
  return true;
}
