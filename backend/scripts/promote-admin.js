import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();
const phone = process.argv[2];
if (!phone || !/^\+[1-9]\d{7,14}$/.test(phone)) {
  console.error('Usage: npm run admin:promote -- +919876543210');
  process.exitCode = 1;
} else {
  try {
    const user = await prisma.user.update({ where: { phone }, data: { role: 'ADMIN' }, select: { id: true, phone: true, role: true } });
    console.log('Promoted account:', user);
  } catch (error) {
    console.error('Could not promote account. Verify the user has completed OTP registration first.', error.message);
    process.exitCode = 1;
  } finally { await prisma.$disconnect(); }
}
