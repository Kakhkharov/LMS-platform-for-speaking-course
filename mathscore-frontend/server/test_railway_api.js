const BASE_URL = 'https://marvelous-nourishment-production-c87958d0.up.railway.app';
const fs = require('fs');

async function testRailway() {
  try {
    console.log('1. Admin login on Railway...');
    const loginRes = await fetch(`${BASE_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'musurmonqahharov747@gmail.com', password: 'Musulmon2026$' })
    });

    if (!loginRes.ok) {
      console.error('Admin login failed:', loginRes.status, await loginRes.text());
      return;
    }

    const { token } = await loginRes.json();
    console.log('Admin login OK! Getting students from Railway...');

    const res = await fetch(`${BASE_URL}/api/students`, {
      headers: { 'Authorization': 'Bearer ' + token }
    });

    if (!res.ok) {
      console.error('Get students failed:', res.status, await res.text());
      return;
    }

    const students = await res.json();
    console.log('Total students on Railway:', students.length);

    fs.writeFileSync('mathscore-backend/railway_students.json', JSON.stringify(students, null, 2));

    // Test a sample student login on Railway directly:
    const farangiz = students.find(s => s.email.includes('farangizqoshnazarova0'));
    console.log('Farangiz on Railway:', farangiz);

    // Test with the password that was sent in previous chat (PR-873586):
    const test1 = await fetch(`${BASE_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'farangizqoshnazarova0@gmail.com', password: 'PR-873586' })
    });
    console.log('Login Farangiz with PR-873586 on Railway:', test1.status);
    if (!test1.ok) {
      console.log('Response:', await test1.text());
    }

  } catch (err) {
    console.error('Error:', err);
  }
}

testRailway();
