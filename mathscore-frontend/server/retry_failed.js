const fs = require('fs');
const path = require('path');

const BASE_URL = 'https://marvelous-nourishment-production-c87958d0.up.railway.app';
const REPORT_FILE = path.join(__dirname, 'resend_execution_results.json');

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function main() {
  console.log('Retry missed/unverified students...');

  const report = JSON.parse(fs.readFileSync(REPORT_FILE, 'utf8'));

  // Filter students who did not get emailSent or loginVerified
  const toRetry = report.results.filter(r => !r.emailSent || !r.loginVerified);
  console.log(`Found ${toRetry.length} students to retry:`, toRetry.map(s => s.name));

  if (toRetry.length === 0) {
    console.log('All 79 students are already 100% verified!');
    return;
  }

  // Admin login
  const adminLoginRes = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'musurmonqahharov747@gmail.com', password: 'Musulmon2026$' })
  });
  const { token } = await adminLoginRes.json();

  for (const std of toRetry) {
    console.log(`\nRetrying for: ${std.name} (${std.email})...`);
    
    // 1. Resend mail & update DB password
    const res = await fetch(`${BASE_URL}/api/students/resend-mail`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + token
      },
      body: JSON.stringify({
        email: std.email,
        name: std.name,
        tariff: 'VIP',
        loginUrl: 'https://practise.uz/student'
      })
    });

    const resendData = await res.json();
    console.log(`  Resend result: sent=${resendData.sent}, password=${resendData.password}`);

    // 2. Test login
    await sleep(500);
    const testLogin = await fetch(`${BASE_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: std.email,
        password: resendData.password
      })
    });

    const loginOk = testLogin.ok;
    console.log(`  Login status: ${testLogin.status} (${loginOk ? 'SUCCESS ✅' : 'FAIL ❌'})`);

    // Update in report
    const targetIdx = report.results.findIndex(r => r.email === std.email);
    if (targetIdx !== -1) {
      report.results[targetIdx].password = resendData.password;
      report.results[targetIdx].emailSent = Boolean(resendData.sent);
      report.results[targetIdx].loginVerified = loginOk;
      report.results[targetIdx].error = resendData.error || null;
    }

    await sleep(1000);
  }

  // Re-calculate totals
  report.successCount = report.results.filter(r => r.password).length;
  report.emailSentCount = report.results.filter(r => r.emailSent).length;
  report.loginVerifiedCount = report.results.filter(r => r.loginVerified).length;

  console.log(`\n===============================================================`);
  console.log(`FINAL RETRY RESULTS:`);
  console.log(`Total: ${report.total}`);
  console.log(`Email Sent: ${report.emailSentCount} / ${report.total}`);
  console.log(`Login Verified: ${report.loginVerifiedCount} / ${report.total}`);
  console.log(`===============================================================\n`);

  fs.writeFileSync(REPORT_FILE, JSON.stringify(report, null, 2), 'utf8');
}

main().catch(console.error);
