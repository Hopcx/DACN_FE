export const APP_NAME = 'DACN'

export const ROUTES = {
  home: '/',
  login: '/auth/login',
  register: '/auth/register',
  selectRole: '/auth/register/role',
  adminDashboard: '/admin/dashboard',
  profile: '/admin/profile',
  teacherProfile: '/teacher/profile',
  studentProfile: '/student/profile',
  users: '/admin/users',
  levels: '/admin/levels',
  permissions: '/admin/permissions',
  userPermissions: '/admin/user-permissions',
  subjects: '/admin/subjects',
  rooms: '/admin/rooms',
  attempts: '/admin/attempts',
  classes: '/admin/classes',
  questions: '/admin/questions',
  questionGroups: '/admin/question-groups',   // To-be T18
  misconceptions: '/admin/misconceptions',   // To-be T24
  exams: '/admin/exams',
  schedules: '/admin/schedules',
  myClasses: '/student/classes',
  teacherClasses: '/teacher/classes',
  teacherOverview: '/teacher/overview',
  audit: '/admin/audit',
  orphanMedia: '/admin/media-orphans',
  mySchedules: '/student/schedules',
  myPractice: '/student/practice',
  myAnalysis: '/student/analysis',
  myReview: '/student/review',       // To-be T23
  myNotebook: '/student/notebook',   // To-be T23
}
