import express from 'express';
import { db } from '../db.js';
import { authMiddleware } from '../auth.js';
import {
  buildCatalogV2Tree,
  bulkMoveProductsToGroup,
  bulkUpdateCatalogPrices,
  queryCatalogV2Items,
} from '../utils/catalog-v2.js';

export const adminCatalogV2Router = express.Router();

function handleError(res, error, logPrefix) {
  if (error?.status && error?.code) {
    return res.status(error.status).json({ error: error.code, message: error.message });
  }
  console.error(logPrefix, error);
  return res.status(500).json({ error: 'failed', message: error?.message || 'Internal error' });
}

adminCatalogV2Router.get('/api/admin/catalog-v2/tree', authMiddleware, (_req, res) => {
  try {
    res.json(buildCatalogV2Tree(db));
  } catch (error) {
    handleError(res, error, '[catalog-v2] Tree error:');
  }
});

adminCatalogV2Router.get('/api/admin/catalog-v2/items', authMiddleware, (req, res) => {
  try {
    const result = queryCatalogV2Items(db, {
      scope: typeof req.query.scope === 'string' ? req.query.scope : 'all',
      categoryId: typeof req.query.categoryId === 'string' ? req.query.categoryId : null,
      groupId: typeof req.query.groupId === 'string' ? req.query.groupId : null,
      includeChildren: req.query.includeChildren !== 'false',
      search: typeof req.query.search === 'string' ? req.query.search : '',
      page: req.query.page,
      limit: req.query.limit,
    });
    res.json(result);
  } catch (error) {
    handleError(res, error, '[catalog-v2] Items error:');
  }
});

adminCatalogV2Router.post('/api/admin/catalog-v2/bulk/move-group', authMiddleware, (req, res) => {
  try {
    const result = bulkMoveProductsToGroup(db, req.body || {});
    res.json(result);
  } catch (error) {
    handleError(res, error, '[catalog-v2] Bulk move error:');
  }
});

adminCatalogV2Router.post('/api/admin/catalog-v2/bulk/price', authMiddleware, (req, res) => {
  try {
    const result = bulkUpdateCatalogPrices(db, req.body || {});
    res.json(result);
  } catch (error) {
    handleError(res, error, '[catalog-v2] Bulk price error:');
  }
});
