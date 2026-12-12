import { Router } from 'express';
import { getHeatmap } from '../services/heatmap.js';
import { heatmapToGeoJson } from '../services/hotspots.js';

const VALID_CATEGORIES = new Set(['HARASSMENT', 'POOR_LIGHTING', 'ISOLATED_AREA', 'STALKING', 'OTHER']);
const router = Router();

router.get('/', async (req, res, next) => {
  try {
    const sinceDays = Math.min(365, Math.max(1, Number(req.query.sinceDays || 180)));
    const category = req.query.category ? String(req.query.category).toUpperCase() : undefined;
    if (category && !VALID_CATEGORIES.has(category)) {
      return res.status(400).json({ error: 'Invalid category' });
    }
    const points = await getHeatmap({ sinceDays, category });
    res.json(heatmapToGeoJson(points));
  } catch (e) {
    next(e);
  }
});

export default router;
