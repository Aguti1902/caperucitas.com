import { Request, Response } from 'express';
import * as cruising from '../services/cruising.service';

function handle(fn: (req: Request) => Promise<unknown>) {
  return async (req: Request, res: Response) => {
    try {
      res.set('Cache-Control', 'no-store');
      res.json(await fn(req));
    } catch (err: any) {
      if (err instanceof cruising.CruisingError) return res.status(err.status).json({ error: err.message });
      console.error('❌ Cruising:', err);
      res.status(500).json({ error: 'Ha ocurrido un error. Inténtalo de nuevo.' });
    }
  };
}

export const activate = handle((req) => cruising.activate(req.body || {}, req.ip));
export const sync = handle((req) => cruising.sync(req.body?.token, req.body?.lat, req.body?.lng));
export const disconnect = handle(async (req) => {
  await cruising.disconnect(req.body?.token, req.body?.panic === true);
  return { ok: true };
});
export const requestExact = handle((req) => cruising.requestExact(req.body?.token, req.body?.toId));
export const respondExact = handle((req) =>
  cruising.respondExact(req.body?.token, req.body?.requestId, req.body?.accept === true)
);
export const revokeExact = handle((req) => cruising.revokeExact(req.body?.token, req.body?.requestId));
export const block = handle((req) => cruising.block(req.body?.token, req.body?.id));
export const report = handle((req) => cruising.report(req.body?.token, req.body?.id, req.body?.reason));
export const stats = handle(() => cruising.publicStats());

// Panel admin
export const adminOverview = handle(() => cruising.adminOverview());
export const adminBan = handle((req) => cruising.adminBanFromReport(String(req.params.id)));
export const adminUnban = handle((req) => cruising.adminUnbanFromReport(String(req.params.id)));
export const adminDismiss = handle((req) => cruising.adminDismissReport(String(req.params.id)));
