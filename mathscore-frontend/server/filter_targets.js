const fs = require('fs');

const studentsData = require('C:/Users/Acer/.gemini/antigravity/brain/cb20482d-ccc7-4184-9c68-939c0fedb060/scratch/students_data.js');
const rwStudents = JSON.parse(fs.readFileSync('mathscore-backend/railway_students.json', 'utf8'));

// The 79 genuine students from the official list
console.log('Original official students count:', studentsData.length);

// Let's verify which of these 79 students are in Railway:
const rwMap = new Map();
rwStudents.forEach(s => rwMap.set(s.email.toLowerCase().trim(), s));

const verifiedTargetStudents = [];
for (const std of studentsData) {
  const cleanEmail = std.email.toLowerCase().trim();
  const dbUser = rwMap.get(cleanEmail);
  verifiedTargetStudents.push({
    no: std.no,
    name: std.name,
    email: cleanEmail,
    dbId: dbUser?.id || null,
    inDb: Boolean(dbUser),
    course: 'IELTS Speaking Masterclass',
    tariff: 'VIP'
  });
}

console.log('Total verified target students:', verifiedTargetStudents.length);
console.log('In DB count:', verifiedTargetStudents.filter(s => s.inDb).length);

fs.writeFileSync('mathscore-backend/target_students_to_resend.json', JSON.stringify(verifiedTargetStudents, null, 2));
console.log('Saved to mathscore-backend/target_students_to_resend.json');
