const BASE_URL = 'https://marvelous-nourishment-production-c87958d0.up.railway.app';

async function testDilnora() {
  const tests = [
    'PR-947303',
    'PR-947303 ',
    ' PR-947303',
    'pr-947303',
    'PR-11fd0e',
    'PR-ea3db5'
  ];

  for (const p of tests) {
    const res = await fetch(`${BASE_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'hamidovadilnora2609@gmail.com', password: p })
    });
    console.log(`Password "${p}": status = ${res.status} (${await res.text()})`);
    if (res.ok) break;
  }
}

testDilnora();
