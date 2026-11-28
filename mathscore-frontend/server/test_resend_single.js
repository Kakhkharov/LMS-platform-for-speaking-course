const BASE_URL = 'https://marvelous-nourishment-production-c87958d0.up.railway.app';

async function testResendSingle() {
  // 1. Admin login
  const loginRes = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'musurmonqahharov747@gmail.com', password: 'Musulmon2026$' })
  });
  const { token } = await loginRes.json();

  console.log('Admin logged in. Now calling resend-mail for Dilnora Hamidova...');
  const resendRes = await fetch(`${BASE_URL}/api/students/resend-mail`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ' + token
    },
    body: JSON.stringify({
      email: 'hamidovadilnora2609@gmail.com',
      name: 'Dilnora Hamidova',
      tariff: 'VIP'
    })
  });

  const resendData = await resendRes.json();
  console.log('Resend response:', resendData);

  // Now immediately try logging in with the newly returned password:
  console.log(`Trying login with new password: ${resendData.password}...`);
  const testLogin = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'hamidovadilnora2609@gmail.com',
      password: resendData.password
    })
  });

  console.log(`Login status: ${testLogin.status}`);
  if (testLogin.ok) {
    const studentData = await testLogin.json();
    console.log('LOGIN SUCCESS! Student:', studentData.user?.name, studentData.user?.email);
  } else {
    console.log('LOGIN FAILED:', await testLogin.text());
  }
}

testResendSingle().catch(console.error);
