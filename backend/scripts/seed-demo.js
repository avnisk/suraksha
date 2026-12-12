import 'dotenv/config';
import { prisma } from '../src/db.js';
import { geohash } from '../src/utils/geo.js';

const DEMO_LAT = Number(process.env.DEMO_AREA_LAT || 12.9716);
const DEMO_LON = Number(process.env.DEMO_AREA_LON || 77.5946);
const ADMIN_PHONE = process.env.DEMO_ADMIN_PHONE || '+919999999999';

const SEED_REPORTS = [
  {
    category: 'POOR_LIGHTING',
    latOffset: 0.002,
    lonOffset: 0.002,
    status: 'APPROVED',
    daysAgo: 2,
    description: '[SYNTHETIC DEMO] Unlit stretch near bus stop'
  },
  {
    category: 'ISOLATED_AREA',
    latOffset: 0.0022,
    lonOffset: 0.0021,
    status: 'APPROVED',
    daysAgo: 5,
    description: '[SYNTHETIC DEMO] Quiet lane with closed shops after 20:00'
  },
  {
    category: 'HARASSMENT',
    latOffset: 0.0019,
    lonOffset: 0.0023,
    status: 'APPROVED',
    daysAgo: 10,
    description: '[SYNTHETIC DEMO] Verbal harassment reported near junction'
  },
  {
    category: 'STALKING',
    latOffset: -0.0015,
    lonOffset: 0.0012,
    status: 'PENDING',
    daysAgo: 1,
    description: '[SYNTHETIC DEMO] Pending review: person following commuters'
  },
  {
    category: 'POOR_LIGHTING',
    latOffset: 0.0035,
    lonOffset: -0.001,
    status: 'PENDING',
    daysAgo: 0,
    description: '[SYNTHETIC DEMO] Pending review: broken streetlamp'
  }
];

async function main() {
  const admin = await prisma.user.upsert({
    where: { phone: ADMIN_PHONE },
    create: { phone: ADMIN_PHONE, role: 'ADMIN' },
    update: { role: 'ADMIN' },
    select: { id: true, phone: true, role: true }
  });

  let created = 0;
  let skipped = 0;

  for (const item of SEED_REPORTS) {
    const lat = Number((DEMO_LAT + item.latOffset).toFixed(6));
    const lon = Number((DEMO_LON + item.lonOffset).toFixed(6));
    const hash = geohash(lat, lon);
    const existing = await prisma.report.findFirst({
      where: { geohash: hash, description: item.description },
      select: { id: true }
    });
    if (existing) {
      skipped++;
      continue;
    }

    const occurredAt = new Date(Date.now() - item.daysAgo * 86400_000);
    await prisma.report.create({
      data: {
        category: item.category,
        lat,
        lon,
        geohash: hash,
        occurredAt,
        description: item.description,
        status: item.status,
        moderatedAt: item.status === 'APPROVED' ? new Date() : null,
        moderationNote: item.status === 'APPROVED' ? 'Synthetic demo seed' : null
      }
    });
    created++;
  }

  console.log(JSON.stringify({ ok: true, synthetic: true, admin, reportsCreated: created, reportsSkipped: skipped }, null, 2));
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
