import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/auth.js';
import { parse, coordinateSchema } from '../utils/validation.js';
import { distanceMeters } from '../utils/geo.js';
import { timeBucket } from '../safety/scoring.js';
import { getCandidateRoutes } from '../routing/index.js';
import { fetchApprovedReportsForSegments, scoreSegments } from '../routing/segmentScores.js';
import { scoreRoute } from '../routing/routeScoring.js';
import { selectRoutes } from '../routing/selection.js';
import { buildRouteExplanation } from '../routing/explain.js';

const router = Router();
const MAX_DISTANCE_METERS = 50_000;

const suggestSchema = z.object({
  origin: coordinateSchema,
  destination: coordinateSchema,
  departAt: z.coerce.date().optional()
});

router.post('/suggest', authenticate, async (req, res, next) => {
  try {
    const body = parse(suggestSchema, req.body);
    const chord = distanceMeters(
      body.origin.lat,
      body.origin.lon,
      body.destination.lat,
      body.destination.lon
    );
    if (chord > MAX_DISTANCE_METERS) {
      return res.status(400).json({ error: 'Origin and destination must be within 50 km' });
    }

    const now = new Date();
    const refDate = body.departAt || now;
    const bucket = timeBucket(refDate);

    const candidateResult = await getCandidateRoutes(body.origin, body.destination);
    const allSegments = candidateResult.routes.flatMap((r) => r.segments);
    const approvedReports = await fetchApprovedReportsForSegments(allSegments, { now });

    const scoredRoutes = candidateResult.routes.map((route) => {
      const scoredSegs = scoreSegments(route.segments, {
        approvedReports,
        departAt: refDate,
        now
      });
      const routeScore = scoreRoute(scoredSegs);
      return {
        ...route,
        score: routeScore.score,
        segments: routeScore.segments,
        topFactors: routeScore.topFactors,
        contributions: routeScore.contributions
      };
    });

    const { selected, note } = selectRoutes(scoredRoutes);

    const routes = selected.map((route) => ({
      label: route.label,
      durationSec: route.durationSec,
      distanceM: route.distanceM,
      score: route.score,
      polyline: route.coordinates,
      geojson: {
        type: 'LineString',
        coordinates: route.coordinates.map((pt) => [pt.lon, pt.lat])
      },
      segments: route.segments,
      explanation: buildRouteExplanation(route, selected),
      topFactors: route.topFactors
    }));

    const hasSyntheticSegments = candidateResult.syntheticData || routes.length > 0;
    const confidence = candidateResult.syntheticData
      ? 'low (synthetic routing and baseline demonstration data)'
      : 'indicative (OSRM geometry with synthetic baseline segment attributes + community reports)';

    res.json({
      routes,
      ...(note ? { note } : {}),
      ...(candidateResult.warning ? { warning: candidateResult.warning } : {}),
      timeBucket: bucket,
      provider: candidateResult.provider,
      syntheticData: hasSyntheticSegments,
      advisoryOnly: true,
      confidence,
      disclaimer: 'Advisory only. Always keep 112 available.',
      emergencyNumber: '112'
    });
  } catch (e) {
    next(e);
  }
});

export default router;
