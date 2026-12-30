import express from 'express';
import { db } from '../db.js';
import { authMiddleware } from '../auth.js';
import {
  applyCatalogV2GroupRetailPrice,
  buildCatalogV2Tree,
  bulkMoveProductsToGroup,
  bulkSetCatalogV2Discounts,
  bulkUpdateCatalogPrices,
  getCatalogV2RestSettings,
  queryCatalogV2Items,
  resolveCatalogV2CoverRedirect,
  saveCatalogV2RestSettings,
  setCatalogV2GroupNewBadge,
  setCatalogV2GroupTotalControl,
  updateCatalogV2GroupRestThresholds,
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

adminCatalogV2Router.get('/api/admin/catalog-v2/cover/:kind/:id', authMiddleware, async (req, res) => {
  try {
    const result = await resolveCatalogV2CoverRedirect(db, req.params.kind, req.params.id);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    if (result.redirectUrl) {
      return res.redirect(302, result.redirectUrl);
    }
    res.setHeader('Content-Type', result.contentType || 'image/webp');
    return res.send(result.buffer);
  } catch (error) {
    handleError(res, error, '[catalog-v2] Cover error:');
  }
});

adminCatalogV2Router.get('/api/admin/catalog-v2/items', authMiddleware, (req, res) => {
  try {
    const result = queryCatalogV2Items(db, {
      scope: typeof req.query.scope === 'string' ? req.query.scope : 'all',
      categoryId: typeof req.query.categoryId === 'string' ? req.query.categoryId : null,
      groupId: typeof req.query.groupId === 'string' ? req.query.groupId : null,
      includeChildren: req.query.includeChildren !== 'false',
      onlyStock: req.query.onlyStock === 'true' || req.query.onlyStock === '1',
      sort: typeof req.query.sort === 'string' ? req.query.sort : 'default',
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

adminCatalogV2Router.patch('/api/admin/catalog-v2/groups/:id/total-control', authMiddleware, (req, res) => {
  try {
    const result = setCatalogV2GroupTotalControl(db, req.params.id, Boolean(req.body?.totalControl));
    res.json(result);
  } catch (error) {
    handleError(res, error, '[catalog-v2] Total control toggle error:');
  }
});

adminCatalogV2Router.patch('/api/admin/catalog-v2/groups/:id/new-badge', authMiddleware, (req, res) => {
  try {
    const result = setCatalogV2GroupNewBadge(db, req.params.id, {
      untilDate: req.body?.untilDate ?? null,
    });
    res.json(result);
  } catch (error) {
    handleError(res, error, '[catalog-v2] New badge error:');
  }
});

adminCatalogV2Router.patch('/api/admin/catalog-v2/groups/:id/retail-price', authMiddleware, (req, res) => {
  try {
    const result = applyCatalogV2GroupRetailPrice(db, req.params.id, {
      priceRub: req.body?.priceRub,
    });
    res.json(result);
  } catch (error) {
    handleError(res, error, '[catalog-v2] Group retail price error:');
  }
});

adminCatalogV2Router.post('/api/admin/catalog-v2/bulk/discount', authMiddleware, (req, res) => {
  try {
    const result = bulkSetCatalogV2Discounts(db, req.body || {});
    res.json(result);
  } catch (error) {
    handleError(res, error, '[catalog-v2] Bulk discount error:');
  }
});

adminCatalogV2Router.get('/api/admin/catalog-v2/rest-settings', authMiddleware, (_req, res) => {
  try {
    res.json(getCatalogV2RestSettings(db));
  } catch (error) {
    handleError(res, error, '[catalog-v2] Get rest settings error:');
  }
});

adminCatalogV2Router.put('/api/admin/catalog-v2/rest-settings', authMiddleware, (req, res) => {
  try {
    const result = saveCatalogV2RestSettings(db, req.body || {});
    res.json(result);
  } catch (error) {
    handleError(res, error, '[catalog-v2] Save rest settings error:');
  }
});

adminCatalogV2Router.patch('/api/admin/catalog-v2/groups/:id/rest-thresholds', authMiddleware, (req, res) => {
  try {
    const result = updateCatalogV2GroupRestThresholds(db, req.params.id, req.body || {});
    res.json(result);
  } catch (error) {
    handleError(res, error, '[catalog-v2] Update group rest thresholds error:');
  }
});
