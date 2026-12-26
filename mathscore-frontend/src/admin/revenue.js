// Daromad faqat faol VIP talabalardan hisoblanadi: Free va chetlashtirilganlar kirmaydi.
// Umumiy summa, kurslar bo'yicha hisob va grafiklar shu bitta qoidadan foydalanadi.
const MONTHS = ['Yan', 'Fev', 'Mar', 'Apr', 'May', 'Iyun', 'Iyul', 'Avg', 'Sen', 'Okt', 'Noy', 'Dek'];

export const isActiveStudent = (s) => s.status !== 'Chetlashtirilgan';
export const isActiveVip = (s) => isActiveStudent(s) && s.tariff !== 'FREE';

const priceOf = (course) => Number(course?.price) || 0;

function getStudentCourses(student, courses) {
  const own = student.courses?.length
    ? student.courses.map((sc) => courses.find((c) => c.id === sc.id) || courses.find((c) => c.title === sc.title))
    : [courses.find((c) => c.title.toLowerCase() === (student.course || '').toLowerCase())];
  return [...new Set(own.filter(Boolean))];
}

const getStudentRevenue = (student, courses) =>
  getStudentCourses(student, courses).reduce((sum, c) => sum + priceOf(c), 0);

// Ikki kursdagi talaba ikkala kursda ham sanaladi, shuning uchun kurslar yig'indisi umumiy summaga teng.
export function getRevenueReport(students, courses) {
  const rows = courses.map((c) => ({ id: c.id, title: c.title, price: priceOf(c), students: 0, revenue: 0 }));
  const byId = new Map(rows.map((r) => [r.id, r]));
  let withoutCourse = 0;
  students.filter(isActiveVip).forEach((student) => {
    const own = getStudentCourses(student, courses);
    if (!own.length) withoutCourse += 1;
    own.forEach((c) => {
      const row = byId.get(c.id);
      row.students += 1;
      row.revenue += row.price;
    });
  });
  rows.sort((a, b) => b.revenue - a.revenue);
  return { rows, total: rows.reduce((sum, r) => sum + r.revenue, 0), withoutCourse };
}

// Tanlangan yil: qaysi oyda nechta faol VIP talaba qo'shilgan va ularning kurslari qancha turadi
export function getYearlyData(students, courses, year) {
  const rows = MONTHS.map((name) => ({ name, daromad: 0, sotuv: 0 }));
  students.filter(isActiveVip).forEach((student) => {
    const joined = new Date(student.createdAt || NaN);
    if (joined.getFullYear() !== year) return;
    rows[joined.getMonth()].sotuv += 1;
    rows[joined.getMonth()].daromad += getStudentRevenue(student, courses);
  });
  return rows;
}
