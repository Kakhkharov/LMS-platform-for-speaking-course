const { PrismaClient } = require('./node_modules/@prisma/client');
const prisma = new PrismaClient();
const fs = require('fs');

async function main() {
  try {
    const students = await prisma.user.findMany({
      where: { role: 'student' },
      select: {
        id: true,
        name: true,
        email: true,
        status: true,
        password: true,
        course: true,
        streak: true,
        xp: true,
        coins: true,
        activityDates: true,
        phone: true,
        createdAt: true,
        updatedAt: true
      },
      orderBy: { name: 'asc' }
    });

    console.log('Total students:', students.length);

    // Keling, so'nggi 4 soat ichida (parol yuborilganidan beri) kimlar kirganini va kimlar kirmaganini aniqlaymiz:
    // activityDates yoki xp > 0 yoki updatedAt
    const active = [];
    const inactive = [];

    for (const s of students) {
      let hasLoggedIn = false;
      if (s.xp > 0 || s.coins > 0 || (s.activityDates && s.activityDates.length > 0)) {
        hasLoggedIn = true;
      }
      if (hasLoggedIn) {
        active.push(s);
      } else {
        inactive.push(s);
      }
    }

    console.log(`Active (logged in/participated): ${active.length}`);
    console.log(`Inactive: ${inactive.length}`);

    fs.writeFileSync('mathscore-backend/students_status.json', JSON.stringify({
      total: students.length,
      activeCount: active.length,
      inactiveCount: inactive.length,
      inactiveList: inactive.map(s => ({
        id: s.id,
        name: s.name,
        email: s.email,
        phone: s.phone,
        status: s.status,
        updatedAt: s.updatedAt
      })),
      activeList: active.map(s => ({
        id: s.id,
        name: s.name,
        email: s.email,
        xp: s.xp,
        coins: s.coins,
        activityDates: s.activityDates
      }))
    }, null, 2));

    console.log('Written to mathscore-backend/students_status.json');
  } catch (err) {
    console.error('Error:', err);
  } finally {
    await prisma.$disconnect();
  }
}

main();
