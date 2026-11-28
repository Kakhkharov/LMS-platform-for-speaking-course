const fs = require('fs');
const BASE_URL = 'https://marvelous-nourishment-production-c87958d0.up.railway.app';

async function testBatch() {
  const resendFile = 'C:/Users/Acer/.gemini/antigravity/brain/cb20482d-ccc7-4184-9c68-939c0fedb060/scratch/resend_verified_results.json';
  const resendData = JSON.parse(fs.readFileSync(resendFile, 'utf8'));

  console.log(`Testing first 15 students from resend list:`);

  for (let i = 0; i < 15; i++) {
    const std = resendData.results[i];
    const t0 = Date.now();
    try {
      const res = await fetch(`${BASE_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: std.email, password: std.password })
      });
      const ms = Date.now() - t0;
      if (res.ok) {
        const d = await res.json();
        console.log(`[${i + 1}] OK (${ms}ms) -> ${std.name} (${std.email}) | mustChangePassword: ${d.user?.mustChangePassword}`);
      } else {
        const text = await res.text();
        console.log(`[${i + 1}] FAIL ${res.status} (${ms}ms) -> ${std.name} (${std.email}) | error: ${text}`);
      }
    } catch (e) {
      console.log(`[${i + 1}] ERROR -> ${std.name}: ${e.message}`);
    }
  }
}

testBatch();
