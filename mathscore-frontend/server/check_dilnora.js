const { PrismaClient } = require('./node_modules/@prisma/client');
const prisma = new PrismaClient();

async function checkDilnora() {
  const byId = await prisma.user.findUnique({ where: { id: 'ea3db51b-2368-40ef-9fa0-1265345baa18' } });
  console.log('Dilnora by Railway ID in Supabase:', byId ? 'FOUND' : 'NOT FOUND');
  const byEmail = await prisma.user.findMany({ where: { email: { contains: 'hamidovadilnora2609' } } });
  console.log('Dilnora by email in Supabase:', byEmail.map(u => ({ id: u.id, email: u.email, name: u.name, createdAt: u.createdAt, updatedAt: u.updatedAt })));
  const count = await prisma.user.count();
  console.log('Total users in Supabase:', count);
  await prisma.$disconnect();
}
checkDilnora();
