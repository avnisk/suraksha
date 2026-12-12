import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import reportsRouter from '../src/routes/reports.js';
import { prisma } from '../src/db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test('Report model in schema.prisma has no user relation or user/device/ip fields', async () => {
  const schema = await fs.readFile(path.join(__dirname, '../prisma/schema.prisma'), 'utf8');
  const match = schema.match(/model Report \{([\s\S]*?)\}/);
  assert.ok(match, 'Report model must exist in schema.prisma');
  const body = match[1];
  assert.ok(!/\buserId\b/i.test(body), 'Report model must not have userId');
  assert.ok(!/\bdeviceId\b/i.test(body), 'Report model must not have deviceId');
  assert.ok(!/\bip\b/i.test(body), 'Report model must not store IP');
  assert.ok(!/\bUser\b/.test(body), 'Report model must have no User relation');
});

test('POST /api/reports works with no Authorization header and stores no user/device/ip', async (t) => {
  let createdData = null;
  const origRateLimitBucket = prisma.rateLimitBucket;
  const origReport = prisma.report;
  prisma.rateLimitBucket = {
    findUnique: async () => null,
    upsert: async () => ({ key: 'mock', count: 1 })
  };
  prisma.report = {
    findFirst: async () => null,
    create: async ({ data }) => {
      createdData = data;
      return {
        id: 'rep-anon-1',
        category: data.category,
        status: 'PENDING',
        spamFlag: data.spamFlag,
        duplicateCandidateId: data.duplicateCandidateId,
        createdAt: new Date('2026-12-12T10:00:00Z')
      };
    }
  };
  t.after(() => {
    prisma.rateLimitBucket = origRateLimitBucket;
    prisma.report = origReport;
  });

  const app = express();
  app.use(express.json());
  app.use('/api/reports', reportsRouter);
  const server = app.listen(0);
  t.after(() => server.close());

  const { port } = server.address();
  const res = await fetch(`http://127.0.0.1:${port}/api/reports`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      category: 'POOR_LIGHTING',
      lat: 12.9716,
      lon: 77.5946,
      description: 'Streetlight out near bus stop'
    })
  });

  assert.equal(res.status, 201);
  const json = await res.json();
  assert.equal(json.report.status, 'PENDING');
  assert.ok(createdData);
  assert.equal('userId' in createdData, false);
  assert.equal('deviceId' in createdData, false);
  assert.equal('ip' in createdData, false);
});
