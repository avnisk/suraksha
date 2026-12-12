import { Router } from 'express';
import { z } from 'zod';
import { parse } from '../utils/validation.js';
import { scoreRoadSegment } from '../safety/scoring.js';
const router = Router();
const segmentSchema = z.object({ segmentId: z.string().max(120).optional(), incidentCount: z.number().nonnegative().default(0),
  communityReports: z.number().nonnegative().default(0), lighting: z.number().min(0).max(1).default(0),
  footfall: z.number().min(0).max(1).default(0), dataSource: z.enum(['public', 'synthetic', 'mixed']).default('synthetic') });
router.post('/score', (req, res) => {
  const input = parse(segmentSchema, req.body);
  res.json({ segmentId: input.segmentId || null, ...scoreRoadSegment(input), dataSource: input.dataSource });
});
router.get('/model-card', (_req, res) => res.json({
  name: 'Suraksha Explainable Area Safety Score', version: '1.0', method: 'Interpretable weighted scoring',
  unit: 'road segment / area, never person-level', features: ['aggregated incident density', 'time bucket', 'OSM street-lighting evidence', 'nearby shops/transit/POI footfall proxy', 'aggregated community reports'],
  dataSources: ['public aggregated incident statistics where available', 'OpenStreetMap tags and points of interest', 'community reports', 'clearly labelled synthetic seed data for demonstrations'],
  limitations: ['public incident data may be sparse or delayed', 'OSM lighting and footfall tags may be incomplete', 'community reports may be biased or malicious and require moderation', 'score is not a guarantee of safety'],
  biasMitigations: ['area-level only; no demographic profiling', 'show feature contributions and confidence', 'moderate reports before scoring', 'decay old reports', 'display advisory-only warning']
}));
export default router;
