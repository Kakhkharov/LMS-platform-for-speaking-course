const fs = require('fs');
const BASE_URL = 'https://marvelous-nourishment-production-c87958d0.up.railway.app';

async function testAllLoginsOnRailway() {
  const resendFile = 'C:/Users/Acer/.gemini/antigravity/brain/cb20482d-ccc7-4184-9c68-939c0fedb060/scratch/resend_verified_results.json';
  const resendData = JSON.parse(fs.readFileSync(resendFile, 'utf8'));

  console.log(`Testing logins on Railway for ${resendData.results.length} students...`);

  const successful = [];
  const failed = [];

  for (let i = 0; i < resendData.results.length; i++) {
    const std = resendData.results[i];
    try {
      const res = await fetch(`${BASE_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: std.email, password: std.password })
      });

      if (res.ok) {
        const d = await res.json();
        successful.push({
          index: i + 1,
          name: std.name,
          email: std.email,
          password: std.password,
          mustChangePassword: d.user?.mustChangePassword,
          userId: d.user?.id
        });
      } else {
        const errText = await res.text();
        failed.push({
          index: i + 1,
          name: std.name,
          email: std.email,
          password: std.password,
          status: res.status,
          error: errText
        });
      }
    } catch (err) {
      failed.push({
        index: i + 1,
        name: std.name,
        email: std.email,
        password: std.password,
        error: err.message
      });
    }

    if ((i + 1) % 10 === 0 || i === resendData.results.length - 1) {
      console.log(`Progress: ${i + 1}/${resendData.results.length} (Success: ${successful.length}, Failed: ${failed.length})`);
    }
  }

  console.log('\n================ FINAL RESULTS ================');
  console.log(`Total tested: ${resendData.results.length}`);
  console.log(`Success: ${successful.length}`);
  console.log(`Failed: ${failed.length}`);
  console.log('===============================================\n');

  if (failed.length > 0) {
    console.log('FAILED STUDENTS:');
    failed.forEach(f => console.log(`- [${f.index}] ${f.name} (${f.email}): ${f.password} -> ${f.status} ${f.error}`));
  }

  fs.writeFileSync('mathscore-backend/railway_login_test_results.json', JSON.stringify({
    total: resendData.results.length,
    successCount: successful.length,
    failedCount: failed.length,
    successful,
    failed
  }, null, 2));
}

testAllLoginsOnRailway();
