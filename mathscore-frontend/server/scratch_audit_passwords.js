const { PrismaClient } = require('./node_modules/@prisma/client');
const prisma = new PrismaClient();
const bcrypt = require('./node_modules/bcryptjs');
const fs = require('fs');

async function testAllPasswords() {
  try {
    const resendFile = 'C:/Users/Acer/.gemini/antigravity/brain/cb20482d-ccc7-4184-9c68-939c0fedb060/scratch/resend_verified_results.json';
    if (!fs.existsSync(resendFile)) {
      console.log('Resend results file not found!');
      return;
    }

    const resendData = JSON.parse(fs.readFileSync(resendFile, 'utf8'));
    console.log(`Checking ${resendData.results.length} students from resend list against DB...`);

    const users = await prisma.user.findMany({
      where: { role: 'student' }
    });

    const userMap = new Map();
    users.forEach(u => {
      userMap.set(u.email.toLowerCase().trim(), u);
    });

    let matchCount = 0;
    let mismatchCount = 0;
    let notFoundCount = 0;

    const mismatches = [];
    const notFound = [];
    const matches = [];

    for (const r of resendData.results) {
      const cleanEmail = r.email.toLowerCase().trim();
      const user = userMap.get(cleanEmail);

      if (!user) {
        notFoundCount++;
        notFound.push({ name: r.name, email: cleanEmail, sentPassword: r.password });
        continue;
      }

      const isMatch = bcrypt.compareSync(r.password, user.password);
      if (isMatch) {
        matchCount++;
        matches.push({ name: user.name, email: cleanEmail, password: r.password, id: user.id });
      } else {
        mismatchCount++;
        mismatches.push({
          name: user.name,
          email: cleanEmail,
          sentPassword: r.password,
          dbPasswordHash: user.password,
          id: user.id
        });
      }
    }

    console.log(`\n================ RESULT ================`);
    console.log(`Matched: ${matchCount}`);
    console.log(`Mismatched: ${mismatchCount}`);
    console.log(`Not found in DB: ${notFoundCount}`);
    console.log(`========================================\n`);

    if (mismatches.length > 0) {
      console.log('MISMATCHED STUDENTS:');
      mismatches.forEach(m => console.log(`- ${m.name} (${m.email}): sent password=${m.sentPassword}`));
    }

    if (notFound.length > 0) {
      console.log('NOT FOUND STUDENTS:');
      notFound.forEach(m => console.log(`- ${m.name} (${m.email}): sent password=${m.sentPassword}`));
    }

    fs.writeFileSync('mathscore-backend/password_audit.json', JSON.stringify({
      matchCount,
      mismatchCount,
      notFoundCount,
      mismatches,
      notFound,
      matches
    }, null, 2));

  } catch (err) {
    console.error('Audit error:', err);
  } finally {
    await prisma.$disconnect();
  }
}

testAllPasswords();
