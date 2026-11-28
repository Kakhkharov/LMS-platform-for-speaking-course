const fs = require('fs');

const studentsData = require('C:/Users/Acer/.gemini/antigravity/brain/cb20482d-ccc7-4184-9c68-939c0fedb060/scratch/students_data.js');
const rwStudents = JSON.parse(fs.readFileSync('mathscore-backend/railway_students.json', 'utf8'));

console.log('Students in students_data.js:', studentsData.length);
console.log('Students in Railway:', rwStudents.length);

// Clean active students from Railway
const activeRw = rwStudents.filter(s => !s.email.includes('.archived'));

// Map of all target students by clean email
const studentMap = new Map();

// 1. Add students from studentsData
studentsData.forEach(s => {
  const cleanEmail = s.email.toLowerCase().trim();
  studentMap.set(cleanEmail, {
    name: s.name.trim(),
    email: cleanEmail,
    source: 'pdf_list',
    tariff: 'VIP',
    course: 'IELTS Speaking Masterclass'
  });
});

// 2. Also check active Railway students
activeRw.forEach(s => {
  const cleanEmail = s.email.toLowerCase().trim();
  if (!studentMap.has(cleanEmail)) {
    studentMap.set(cleanEmail, {
      name: s.name.trim(),
      email: cleanEmail,
      source: 'railway_db',
      tariff: s.tariff || 'VIP',
      course: s.course || (s.courses?.[0]?.title) || 'IELTS Speaking Masterclass'
    });
  }
});

const fullList = Array.from(studentMap.values());
console.log('Total unified students count:', fullList.length);

fs.writeFileSync('mathscore-backend/unified_students_list.json', JSON.stringify(fullList, null, 2));
console.log('Saved to mathscore-backend/unified_students_list.json');
