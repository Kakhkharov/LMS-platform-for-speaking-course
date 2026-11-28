const { PrismaClient } = require('./node_modules/@prisma/client');
const prisma = new PrismaClient();

async function findDups() {
  const users = await prisma.user.findMany({
    where: {
      email: { contains: 'farangizqoshnazarova0' }
    }
  });
  console.log('Users matching farangizqoshnazarova0 in direct DB:', users.length);
  users.forEach(u => console.log(u.id, u.email, u.name, u.createdAt, u.updatedAt));
  await prisma.$disconnect();
}
findDups();
