const fs = require('fs');
const path = require('path');

const BASE_URL = 'https://marvelous-nourishment-production-c87958d0.up.railway.app';
const TARGETS_FILE = path.join(__dirname, 'target_students_to_resend.json');

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function main() {
  console.log('===============================================================');
  console.log('TALABALARGA PAROLLARNI QAYTA YUBORISH VA TEKSHIRISH BOSHQARUVI');
  console.log('===============================================================\n');

  // 1. Admin login
  console.log('1. Admin hisobiga kirish...');
  const adminLoginRes = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'musurmonqahharov747@gmail.com', password: 'Musulmon2026$' })
  });

  if (!adminLoginRes.ok) {
    throw new Error(`Admin kirishi muvaffaqiyatsiz bo'ldi: ${adminLoginRes.status} ${await adminLoginRes.text()}`);
  }

  const { token } = await adminLoginRes.json();
  console.log('Admin muvaffaqiyatli kirdi! Token olindi.\n');

  // 2. Read targets
  const students = JSON.parse(fs.readFileSync(TARGETS_FILE, 'utf8'));
  console.log(`Qayta yuboriladigan jami talabalar: ${students.length} nafar\n`);

  const results = [];
  let successCount = 0;
  let emailSentCount = 0;
  let loginVerifiedCount = 0;

  for (let i = 0; i < students.length; i++) {
    const std = students[i];
    const index = i + 1;
    const cleanEmail = std.email.trim().toLowerCase();

    console.log(`---------------------------------------------------------------`);
    console.log(`[${index}/${students.length}] ${std.name} (${cleanEmail})`);

    let resendData = null;
    let attempts = 0;
    const maxAttempts = 2;

    while (attempts < maxAttempts) {
      attempts++;
      try {
        const res = await fetch(`${BASE_URL}/api/students/resend-mail`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': 'Bearer ' + token
          },
          body: JSON.stringify({
            email: cleanEmail,
            name: std.name,
            tariff: 'VIP',
            loginUrl: 'https://practise.uz/student'
          })
        });

        if (res.ok) {
          resendData = await res.json();
          break;
        } else {
          console.warn(`  Urush ${attempts}: Resend API status ${res.status} (${await res.text()})`);
          await sleep(2000);
        }
      } catch (err) {
        console.warn(`  Urush ${attempts} tarmoq xatosi: ${err.message}`);
        await sleep(2000);
      }
    }

    if (!resendData || !resendData.password) {
      console.error(`  ❌ XATOLIK: Parol yangilanmadi!`);
      results.push({
        no: std.no,
        name: std.name,
        email: cleanEmail,
        password: null,
        emailSent: false,
        loginVerified: false,
        error: 'Resend API failed'
      });
      continue;
    }

    const newPassword = resendData.password;
    const isEmailSent = Boolean(resendData.sent);
    if (isEmailSent) emailSentCount++;

    console.log(`  🔑 Yangi parol: ${newPassword} | Email yuborildi: ${isEmailSent ? '✅' : '❌ (' + resendData.error + ')'}`);

    // Verify login with new password
    let loginOk = false;
    try {
      const loginTestRes = await fetch(`${BASE_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: cleanEmail,
          password: newPassword
        })
      });

      if (loginTestRes.ok) {
        loginOk = true;
        loginVerifiedCount++;
        console.log(`  🔐 Tizimga kirish: MUVAFFAQIYATLI (200 OK) ✅`);
      } else {
        console.error(`  ⚠️ Tizimga kirish xatosi: status ${loginTestRes.status}`);
      }
    } catch (loginErr) {
      console.error(`  ⚠️ Tizimga kirishda tarmoq xatosi: ${loginErr.message}`);
    }

    successCount++;
    results.push({
      no: std.no,
      name: std.name,
      email: cleanEmail,
      password: newPassword,
      emailSent: isEmailSent,
      loginVerified: loginOk,
      error: resendData.error || null
    });

    // Pause between students for smooth sending
    await sleep(800);
  }

  console.log(`\n===============================================================`);
  console.log(`YAKUNIY NATIJALAR`);
  console.log(`Jami talabalar: ${students.length}`);
  console.log(`Bazada paroli yangilanganlar: ${successCount}`);
  console.log(`Email yetkazilganlar: ${emailSentCount}`);
  console.log(`Tizimga kirishi tekshirilib tasdiqlanganlar: ${loginVerifiedCount}`);
  console.log(`===============================================================\n`);

  fs.writeFileSync(
    path.join(__dirname, 'resend_execution_results.json'),
    JSON.stringify({
      timestamp: new Date().toISOString(),
      total: students.length,
      successCount,
      emailSentCount,
      loginVerifiedCount,
      results
    }, null, 2),
    'utf8'
  );

  console.log('Hisobot fayli saqlandi: resend_execution_results.json');
}

main().catch(err => {
  console.error('Fatal execution error:', err);
  process.exit(1);
});
