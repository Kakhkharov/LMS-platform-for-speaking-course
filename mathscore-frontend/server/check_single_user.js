const { PrismaClient } = require('./node_modules/@prisma/client');
const prisma = new PrismaClient();
const bcrypt = require('./node_modules/bcryptjs');

async function checkOne() {
  const user = await prisma.user.findFirst({
    where: { email: { contains: 'farangizqoshnazarova0' } }
  });
  console.log('User in DB:', {
    id: user.id,
    name: user.name,
    email: user.email,
    updatedAt: user.updatedAt,
    createdAt: user.createdAt,
    passwordHash: user.password
  });

  // Test various possible passwords:
  const tests = [
    'PR-873586',
    'pr-873586',
    'PR-873586 ',
    ' PR-873586',
    'PR-102938',
    'student123',
    '123456',
    'Farangiz123',
    'Farangiz2026',
    'PR-427a61',
    'PR-55ca8e'
  ];

  for (const t of tests) {
    console.log(`Test '${t}':`, bcrypt.compareSync(t, user.password));
  }

  await prisma.$disconnect();
}
checkOne();
