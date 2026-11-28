const { PrismaClient } = require('./node_modules/@prisma/client');
const prisma = new PrismaClient();

async function check() {
  try {
    const logs = await prisma.securityLog.findMany({
      where: {
        timestamp: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) }
      },
      orderBy: { timestamp: 'desc' },
      take: 200
    });
    console.log('Total security logs in last 24h:', logs.length);
    logs.forEach(l => console.log(l.createdAt.toISOString(), l.type, l.message));
  } catch (err) {
    console.error('Error:', err);
  } finally {
    await prisma.$disconnect();
  }
}
check();
