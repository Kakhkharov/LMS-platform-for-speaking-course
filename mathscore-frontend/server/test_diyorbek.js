const BASE_URL = 'https://marvelous-nourishment-production-c87958d0.up.railway.app';

async function testDiyorbek() {
  const tests = [
    'PR-328356',
    'pr-328356',
    'PR-328356 ',
    ' PR-328356',
    'PR-fcc0d3',
    'PR-000000'
  ];

  for (const p of tests) {
    const res = await fetch(`${BASE_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'diyorasatillayev@gmail.com', password: p })
    });
    console.log(`Password "${p}": status = ${res.status}`);
    if (res.ok) {
      console.log('SUCCESS with:', p);
      break;
    }
  }
}

testDiyorbek();
