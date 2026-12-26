import express from 'express';
import { db } from '../db.js';
import { authMiddleware } from '../auth.js';
import {
  buildProcurementV2Overview,
  bulkUpdateSupplyStatus,
  getProcurementV2GroupItems,
  getWarehouseRestockCandidates,
  updateProcurementV2Group,
  updateProcurementV2Settings,
} from '../utils/procurement-v2.js';

export const crmProcurementsV2Router = express.Router();

function handleError(res, error, logPrefix) {
  if (error?.status && error?.code) {
    return res.status(error.status).json({ error: error.code, message: error.message });
  }
  console.error(logPrefix, error);
  return res.status(500).json({ error: 'failed', message: error?.message || 'Internal error' });
}

crmProcurementsV2Router.get('/api/admin/crm/procurements-v2/overview', authMiddleware, (_req, res) => {
  try {
    res.json(buildProcurementV2Overview(db));
  } catch (error) {
    handleError(res, error, '[crm-v2] Overview error:');
  }
});

crmProcurementsV2Router.get('/api/admin/crm/procurements-v2/groups/:groupId/items', authMiddleware, async (req, res) => {
  try {
    const items = await getProcurementV2GroupItems(db, req.params.groupId);
    res.json({ items });
  } catch (error) {
    handleError(res, error, '[crm-v2] Group items error:');
  }
});

crmProcurementsV2Router.get('/api/admin/crm/procurements-v2/restock-candidates', authMiddleware, async (req, res) => {
  try {
    const groupIdsRaw = typeof req.query.groupIds === 'string' ? req.query.groupIds.trim() : '';
    const groupIds = groupIdsRaw ? groupIdsRaw.split(',').map((s) => s.trim()).filter(Boolean) : null;
    const targetRetail = req.query.targetRetail !== undefined ? Number(req.query.targetRetail) : 1;
    const items = await getWarehouseRestockCandidates(db, { groupIds, targetRetail });
    res.json({ items });
  } catch (error) {
    handleError(res, error, '[crm-v2] Restock candidates error:');
  }
});

crmProcurementsV2Router.patch('/api/admin/crm/procurements-v2/groups/:groupId', authMiddleware, (req, res) => {
  try {
    const updated = updateProcurementV2Group(
      db,
      req.params.groupId,
      req.body || {},
      req.user?.u || 'admin',
    );
    res.json({ ok: true, group: updated });
  } catch (error) {
    handleError(res, error, '[crm-v2] Update group error:');
  }
});

crmProcurementsV2Router.post('/api/admin/crm/procurements-v2/groups/bulk-status', authMiddleware, (req, res) => {
  try {
    const result = bulkUpdateSupplyStatus(db, req.body || {});
    res.json({ ok: true, ...result });
  } catch (error) {
    handleError(res, error, '[crm-v2] Bulk status error:');
  }
});

crmProcurementsV2Router.patch('/api/admin/crm/procurements-v2/settings', authMiddleware, (req, res) => {
  try {
    const settings = updateProcurementV2Settings(db, req.body || {});
    res.json({ ok: true, settings });
  } catch (error) {
    handleError(res, error, '[crm-v2] Update settings error:');
  }
});
