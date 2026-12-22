/**
 * Sample demonstration data for TaskNest.
 * Dates are generated relative to "today" so the demo always shows realistic
 * upcoming deadlines, overdue tasks and recent activity.
 *
 * Demo password for every account: demo123
 */
import { daysFromNow, dateTimeFromNow } from '../utils/helpers';

const PASSWORD = 'demo123';

/** Accounts added in seed version 2 (coordinator + review panel). Exported so older demo databases can be upgraded in place. */
const EXTRA_STAFF = [
  { id: 'u17', name: 'Dr. Lakshmi Narayanan', email: 'coordinator@tasknest.edu', role: 'coordinator', department: 'Computer Science', designation: 'Project Coordinator', phone: '+91 80 2345 6700', bio: 'Coordinates final-year project reviews, guides and panels.', skills: ['Project Management', 'Assessment'] },
  { id: 'u18', name: 'Dr. Anil Kumar', email: 'anil.kumar@tasknest.edu', role: 'panel', department: 'Computer Science', designation: 'Professor', phone: '+91 80 2345 6701', bio: 'Review panel member. Distributed systems and software architecture.', skills: ['Software Architecture', 'Cloud'] },
  { id: 'u19', name: 'Prof. Meenakshi Iyer', email: 'meenakshi.iyer@tasknest.edu', role: 'panel', department: 'Information Technology', designation: 'Associate Professor', phone: '+91 80 2345 6702', bio: 'Review panel member. Databases and information retrieval.', skills: ['Databases', 'Information Retrieval'] },
];

export const DEMO_ACCOUNTS = [
  { role: 'student', email: 'aarav@tasknest.edu', label: 'Student', name: 'Aarav Sharma' },
  { role: 'leader', email: 'ananya@tasknest.edu', label: 'Team Leader', name: 'Ananya Iyer' },
  { role: 'faculty', email: 'kavitha.rao@tasknest.edu', label: 'Faculty Guide', name: 'Dr. Kavitha Rao' },
  { role: 'coordinator', email: 'coordinator@tasknest.edu', label: 'Project Coordinator', name: 'Dr. Lakshmi Narayanan' },
  { role: 'panel', email: 'anil.kumar@tasknest.edu', label: 'Panel Member', name: 'Dr. Anil Kumar' },
];

const users = [
  { id: 'u1', name: 'Aarav Sharma', email: 'aarav@tasknest.edu', role: 'student', department: 'Computer Science', rollNo: 'CS21-014', phone: '+91 98450 11201', bio: 'Front-end enthusiast. Loves maps, React and clean UI.', skills: ['React', 'JavaScript', 'Figma'] },
  { id: 'u2', name: 'Priya Nair', email: 'priya@tasknest.edu', role: 'student', department: 'Computer Science', rollNo: 'CS21-037', phone: '+91 98450 11202', bio: 'UI/UX designer focused on accessible interfaces.', skills: ['Figma', 'Accessibility', 'CSS'] },
  { id: 'u3', name: 'Rahul Verma', email: 'rahul@tasknest.edu', role: 'student', department: 'Computer Science', rollNo: 'CS21-052', phone: '+91 98450 11203', bio: 'Backend and algorithms. Graph theory fan.', skills: ['Java', 'Spring Boot', 'SQL'] },
  { id: 'u4', name: 'Sneha Patel', email: 'sneha@tasknest.edu', role: 'student', department: 'Computer Science', rollNo: 'CS21-061', phone: '+91 98450 11204', bio: 'QA and test automation.', skills: ['Selenium', 'Jest', 'Documentation'] },
  { id: 'u5', name: 'Karan Mehta', email: 'karan@tasknest.edu', role: 'student', department: 'Information Technology', rollNo: 'IT21-008', phone: '+91 98450 11205', bio: 'Machine learning and NLP.', skills: ['Python', 'spaCy', 'scikit-learn'] },
  { id: 'u6', name: 'Meera Joshi', email: 'meera@tasknest.edu', role: 'student', department: 'Information Technology', rollNo: 'IT21-019', phone: '+91 98450 11206', bio: 'APIs, databases and DevOps.', skills: ['Node.js', 'PostgreSQL', 'Docker'] },
  { id: 'u7', name: 'Arjun Reddy', email: 'arjun@tasknest.edu', role: 'student', department: 'Information Technology', rollNo: 'IT21-033', phone: '+91 98450 11207', bio: 'Dashboards and data visualisation.', skills: ['React', 'D3', 'Bootstrap'] },
  { id: 'u8', name: 'Divya Krishnan', email: 'divya@tasknest.edu', role: 'student', department: 'Computer Science', rollNo: 'CS21-071', phone: '+91 98450 11208', bio: 'Databases and system design.', skills: ['MySQL', 'PHP', 'Laravel'] },
  { id: 'u9', name: 'Nikhil Das', email: 'nikhil@tasknest.edu', role: 'student', department: 'Computer Science', rollNo: 'CS21-080', phone: '+91 98450 11209', bio: 'Web developer.', skills: ['HTML', 'CSS', 'Vue'] },
  { id: 'u15', name: 'Ishaan Gupta', email: 'ishaan@tasknest.edu', role: 'student', department: 'Computer Science', rollNo: 'CS21-090', phone: '', bio: 'Looking for a project team.', skills: ['Python', 'Flutter'] },
  { id: 'u16', name: 'Tanvi Kulkarni', email: 'tanvi@tasknest.edu', role: 'student', department: 'Electronics', rollNo: 'EC21-012', phone: '', bio: 'Embedded systems and IoT.', skills: ['Arduino', 'C', 'PCB design'] },
  { id: 'u10', name: 'Ananya Iyer', email: 'ananya@tasknest.edu', role: 'leader', department: 'Computer Science', rollNo: 'CS21-003', phone: '+91 98450 11210', bio: 'Team leader for Team Alpha. Product thinking and planning.', skills: ['Project Planning', 'React', 'Documentation'] },
  { id: 'u11', name: 'Vikram Singh', email: 'vikram@tasknest.edu', role: 'leader', department: 'Information Technology', rollNo: 'IT21-002', phone: '+91 98450 11211', bio: 'Leads Team Beta. Research and ML.', skills: ['Research', 'Python', 'LaTeX'] },
  { id: 'u12', name: 'Rohan Kapoor', email: 'rohan@tasknest.edu', role: 'leader', department: 'Computer Science', rollNo: 'CS21-005', phone: '+91 98450 11212', bio: 'Leads Team Delta.', skills: ['PHP', 'MySQL'] },
  { id: 'u13', name: 'Dr. Kavitha Rao', email: 'kavitha.rao@tasknest.edu', role: 'faculty', department: 'Computer Science', designation: 'Associate Professor', phone: '+91 80 2345 6789', bio: 'Guides final-year projects in software engineering and AI.', skills: ['Software Engineering', 'AI'] },
  { id: 'u14', name: 'Prof. Suresh Menon', email: 'suresh.menon@tasknest.edu', role: 'faculty', department: 'Computer Science', designation: 'Assistant Professor', phone: '+91 80 2345 6790', bio: 'Database systems and web technologies.', skills: ['Databases', 'Web'] },
  ...EXTRA_STAFF,
].map((u) => ({ ...u, password: PASSWORD, joinedAt: dateTimeFromNow(-120) }));

const teams = [
  {
    id: 't1',
    name: 'Team Alpha',
    description: 'Final-year CSE team building campus-focused mobile solutions.',
    leaderId: 'u10',
    facultyId: 'u13',
    panelIds: ['u18', 'u19'],
    members: [
      { userId: 'u10', role: 'Team Leader', joinedAt: dateTimeFromNow(-210) },
      { userId: 'u1', role: 'Frontend Developer', joinedAt: dateTimeFromNow(-210) },
      { userId: 'u2', role: 'UI/UX Designer', joinedAt: dateTimeFromNow(-210) },
      { userId: 'u3', role: 'Backend Developer', joinedAt: dateTimeFromNow(-210) },
      { userId: 'u4', role: 'Tester / QA', joinedAt: dateTimeFromNow(-200) },
    ],
    createdAt: dateTimeFromNow(-210),
  },
  {
    id: 't2',
    name: 'Team Beta',
    description: 'IT team exploring applied NLP for recruitment.',
    leaderId: 'u11',
    facultyId: 'u13',
    panelIds: ['u18'],
    members: [
      { userId: 'u11', role: 'Team Leader', joinedAt: dateTimeFromNow(-55) },
      { userId: 'u5', role: 'ML Engineer', joinedAt: dateTimeFromNow(-55) },
      { userId: 'u6', role: 'Backend Developer', joinedAt: dateTimeFromNow(-55) },
      { userId: 'u7', role: 'Frontend Developer', joinedAt: dateTimeFromNow(-54) },
    ],
    createdAt: dateTimeFromNow(-55),
  },
  {
    id: 't3',
    name: 'Team Delta',
    description: 'Library digitisation project team.',
    leaderId: 'u12',
    facultyId: 'u14',
    panelIds: ['u19'],
    members: [
      { userId: 'u12', role: 'Team Leader', joinedAt: dateTimeFromNow(-85) },
      { userId: 'u8', role: 'Backend Developer', joinedAt: dateTimeFromNow(-85) },
      { userId: 'u9', role: 'Frontend Developer', joinedAt: dateTimeFromNow(-85) },
    ],
    createdAt: dateTimeFromNow(-85),
  },
];

const projects = [
  {
    id: 'p1',
    title: 'Smart Campus Navigation App',
    description:
      'A mobile-first web app that helps students and visitors find classrooms, labs, offices and events on campus with indoor routes, live notices and accessibility-friendly paths.',
    teamId: 't1',
    guideId: 'u13',
    category: 'Mobile Application',
    status: 'Active',
    startDate: daysFromNow(-60),
    endDate: daysFromNow(45),
    techStack: ['React', 'Spring Boot', 'PostgreSQL', 'Leaflet'],
    objectives: [
      'Interactive campus map with search',
      'Indoor route-finding between buildings',
      'Event and notice board',
      'Accessible routes for wheelchair users',
    ],
    createdBy: 'u10',
    createdAt: dateTimeFromNow(-60),
  },
  {
    id: 'p2',
    title: 'AI Resume Screening System',
    description:
      'An NLP-powered tool that parses resumes, extracts skills and ranks candidates against a job description, with a recruiter dashboard and a bias evaluation report.',
    teamId: 't2',
    guideId: 'u13',
    category: 'Machine Learning / AI',
    status: 'Active',
    startDate: daysFromNow(-50),
    endDate: daysFromNow(30),
    techStack: ['Python', 'spaCy', 'FastAPI', 'React'],
    objectives: ['Resume parsing', 'Skill extraction', 'Candidate ranking', 'Fairness evaluation'],
    createdBy: 'u11',
    createdAt: dateTimeFromNow(-50),
  },
  {
    id: 'p3',
    title: 'IoT Smart Irrigation System',
    description:
      'Soil-moisture sensors and a microcontroller that water campus gardens automatically, with a web dashboard for moisture history and water usage. Completed in the previous semester.',
    teamId: 't1',
    guideId: 'u13',
    category: 'Internet of Things',
    status: 'Completed',
    startDate: daysFromNow(-200),
    endDate: daysFromNow(-100),
    techStack: ['Arduino', 'MQTT', 'Node-RED', 'Chart.js'],
    objectives: ['Sensor network', 'Automatic watering', 'Usage dashboard'],
    createdBy: 'u10',
    createdAt: dateTimeFromNow(-200),
    completedAt: dateTimeFromNow(-101),
  },
  {
    id: 'p4',
    title: 'E-Library Management Portal',
    description:
      'A portal for the department library covering catalogue search, issue and return, fines and e-book access for students and staff.',
    teamId: 't3',
    guideId: 'u14',
    category: 'Web Application',
    status: 'Active',
    startDate: daysFromNow(-80),
    endDate: daysFromNow(10),
    techStack: ['Laravel', 'MySQL', 'Vue'],
    objectives: ['Catalogue search', 'Issue / return workflow', 'Fine calculation', 'E-book reader'],
    createdBy: 'u12',
    createdAt: dateTimeFromNow(-80),
  },
];

let sid = 0;
const sub = (title, done = false) => ({ id: `s${(sid += 1)}`, title, done });
let cid = 0;
const comment = (userId, text, daysAgo) => ({ id: `c${(cid += 1)}`, userId, text, createdAt: dateTimeFromNow(-daysAgo, -2) });
let eid = 0;
const evidence = (uploadedBy, name, daysAgo, opts = {}) => ({
  id: `e${(eid += 1)}`,
  name,
  size: opts.size || 245000,
  type: opts.type || 'application/pdf',
  note: opts.note || '',
  link: opts.link || '',
  uploadedBy,
  uploadedAt: dateTimeFromNow(-daysAgo, -3),
  reviewStatus: opts.review || 'Pending',
  reviewComment: opts.reviewComment || '',
  reviewedBy: opts.review && opts.review !== 'Pending' ? opts.reviewer || 'u13' : null,
});

const task = (o) => ({
  description: '',
  priority: 'Medium',
  dependencies: [],
  subtasks: [],
  evidence: [],
  comments: [],
  createdAt: dateTimeFromNow(o.createdDaysAgo ?? -40),
  updatedAt: dateTimeFromNow(-(o.updatedDaysAgo ?? 2)),
  completedAt: o.status === 'Completed' ? dateTimeFromNow(-(o.completedDaysAgo ?? 5)) : null,
  ...o,
});

const tasks = [
  // ---------- p1 Smart Campus Navigation ----------
  task({ id: 'k1', projectId: 'p1', title: 'Requirement analysis & SRS document', description: 'Interview 20 students and 3 staff members, list functional and non-functional requirements and write the SRS.', assigneeId: 'u10', createdBy: 'u10', priority: 'High', deadline: daysFromNow(-50), status: 'Completed', completedDaysAgo: 51, createdDaysAgo: -60,
    subtasks: [sub('Prepare interview questionnaire', true), sub('Conduct interviews', true), sub('Write SRS draft', true), sub('Guide review', true)],
    evidence: [evidence('u10', 'SRS_SmartCampus_v1.2.pdf', 51, { review: 'Approved', reviewComment: 'Well-structured requirements. Good use cases.' })],
    comments: [comment('u13', 'Please add non-functional requirements for offline use.', 53), comment('u10', 'Added in v1.2, section 4.3.', 52)] }),
  task({ id: 'k2', projectId: 'p1', title: 'UI wireframes & design system', description: 'Low- and high-fidelity wireframes for all screens and a shared component library in Figma.', assigneeId: 'u2', createdBy: 'u10', priority: 'High', deadline: daysFromNow(-40), status: 'Completed', completedDaysAgo: 41, dependencies: ['k1'],
    subtasks: [sub('Low-fidelity wireframes', true), sub('Colour & type tokens', true), sub('High-fidelity mockups', true)],
    evidence: [evidence('u2', 'Figma_Wireframes_Export.png', 41, { type: 'image/png', size: 1840000, review: 'Approved', link: 'https://figma.com/file/demo' })],
    comments: [comment('u1', 'Can we increase tap-target size on the map controls?', 42), comment('u2', 'Done – 48px minimum now.', 41)] }),
  task({ id: 'k3', projectId: 'p1', title: 'Database schema design', description: 'ER diagram and normalised schema for buildings, rooms, paths, events and users.', assigneeId: 'u3', createdBy: 'u10', priority: 'High', deadline: daysFromNow(-35), status: 'Completed', completedDaysAgo: 36, dependencies: ['k1'],
    subtasks: [sub('ER diagram', true), sub('Normalise to 3NF', true), sub('Seed data scripts', true)],
    evidence: [evidence('u3', 'ER_Diagram_v2.pdf', 36, { review: 'Approved' })] }),
  task({ id: 'k4', projectId: 'p1', title: 'User authentication module', description: 'Login, signup and role handling with JWT on the backend.', assigneeId: 'u3', createdBy: 'u10', priority: 'Critical', deadline: daysFromNow(-20), status: 'Completed', completedDaysAgo: 21, dependencies: ['k3'],
    subtasks: [sub('Signup & login endpoints', true), sub('JWT middleware', true), sub('Password reset flow', true)],
    evidence: [evidence('u3', 'auth-module-demo.mp4', 21, { type: 'video/mp4', size: 8200000, review: 'Needs Revision', reviewComment: 'Please show the password reset email in the demo.' })],
    comments: [comment('u4', 'All 14 auth test cases pass.', 20)] }),
  task({ id: 'k5', projectId: 'p1', title: 'Campus map integration', description: 'Integrate the interactive map, building markers, search and zoom-to-building.', assigneeId: 'u1', createdBy: 'u10', priority: 'Critical', deadline: daysFromNow(5), status: 'In Progress', dependencies: ['k2'], updatedDaysAgo: 0,
    subtasks: [sub('Set up map tiles', true), sub('Building markers', true), sub('Search with autocomplete', false), sub('Zoom to building', false)],
    evidence: [evidence('u1', 'map-progress-screenshot.png', 1, { type: 'image/png', size: 920000, note: 'Markers and tiles working.' })],
    comments: [comment('u10', 'Great progress! Can search be ready before the review?', 1), comment('u1', 'Yes, aiming for Friday.', 0)] }),
  task({ id: 'k6', projectId: 'p1', title: 'Indoor route-finding algorithm', description: 'Implement Dijkstra-based routing over the building path graph, including stairs/lift weights.', assigneeId: 'u3', createdBy: 'u10', priority: 'High', deadline: daysFromNow(10), status: 'In Progress', dependencies: ['k3'], updatedDaysAgo: 1,
    subtasks: [sub('Graph model of corridors', true), sub('Dijkstra implementation', true), sub('Accessible-route weights', false), sub('Unit tests', false)] }),
  task({ id: 'k7', projectId: 'p1', title: 'Event & notice board screen', description: 'List upcoming events with filters and allow admins to post notices.', assigneeId: 'u1', createdBy: 'u10', priority: 'Medium', deadline: daysFromNow(-10), status: 'Completed', completedDaysAgo: 11, dependencies: ['k2'],
    subtasks: [sub('Event list UI', true), sub('Filters', true)],
    evidence: [evidence('u1', 'notice-board-pr-link.txt', 11, { type: 'text/plain', size: 1200, link: 'https://github.com/demo/pr/42', review: 'Approved' })] }),
  task({ id: 'k8', projectId: 'p1', title: 'Accessibility audit', description: 'Audit all screens against WCAG 2.2 AA and log issues.', assigneeId: 'u2', createdBy: 'u10', priority: 'Medium', deadline: daysFromNow(-3), status: 'In Progress', updatedDaysAgo: 4,
    subtasks: [sub('Colour contrast check', true), sub('Screen reader pass', false), sub('Keyboard navigation pass', false)] }),
  task({ id: 'k9', projectId: 'p1', title: 'Test plan & test cases', description: 'Write the test plan and 60+ test cases covering all modules.', assigneeId: 'u4', createdBy: 'u10', priority: 'Medium', deadline: daysFromNow(-8), status: 'Completed', completedDaysAgo: 9,
    subtasks: [sub('Test plan document', true), sub('Auth test cases', true), sub('Map test cases', true)],
    evidence: [evidence('u4', 'TestPlan_TestCases.xlsx', 9, { type: 'application/vnd.ms-excel', size: 132000 })] }),
  task({ id: 'k10', projectId: 'p1', title: 'Integration testing', description: 'End-to-end testing of map, routing and auth together.', assigneeId: 'u4', createdBy: 'u10', priority: 'High', deadline: daysFromNow(20), status: 'To Do', dependencies: ['k5', 'k6'] }),
  task({ id: 'k11', projectId: 'p1', title: 'Project report – chapters 1 to 3', description: 'Introduction, literature survey and system design chapters.', assigneeId: 'u10', createdBy: 'u10', priority: 'Medium', deadline: daysFromNow(7), status: 'In Progress',
    subtasks: [sub('Chapter 1 – Introduction', true), sub('Chapter 2 – Literature survey', false), sub('Chapter 3 – System design', false)] }),
  task({ id: 'k12', projectId: 'p1', title: 'Feedback form & ratings', description: 'Let users rate routes and report wrong directions.', assigneeId: 'u1', createdBy: 'u10', priority: 'Low', deadline: daysFromNow(-1), status: 'To Do' }),
  task({ id: 'k13', projectId: 'p1', title: 'Push notifications for events', description: 'Browser push notifications for saved events.', assigneeId: 'u3', createdBy: 'u10', priority: 'Low', deadline: daysFromNow(15), status: 'Blocked',
    comments: [comment('u3', 'Blocked until we get the HTTPS certificate for the demo server.', 3)] }),

  // ---------- p2 AI Resume Screening ----------
  task({ id: 'k21', projectId: 'p2', title: 'Literature survey', description: 'Survey 15 papers on resume parsing and fair ranking.', assigneeId: 'u11', createdBy: 'u11', priority: 'High', deadline: daysFromNow(-40), status: 'Completed', completedDaysAgo: 41,
    evidence: [evidence('u11', 'LitSurvey_ResumeAI.pdf', 41, { review: 'Approved' })] }),
  task({ id: 'k22', projectId: 'p2', title: 'Dataset collection & cleaning', description: 'Collect 2,000 anonymised resumes and clean them.', assigneeId: 'u5', createdBy: 'u11', priority: 'High', deadline: daysFromNow(-28), status: 'Completed', completedDaysAgo: 29,
    subtasks: [sub('Collect public datasets', true), sub('Anonymise PII', true), sub('Label 300 samples', true)],
    evidence: [evidence('u5', 'dataset_stats.ipynb', 29, { type: 'application/x-ipynb+json', size: 410000, review: 'Approved' })] }),
  task({ id: 'k23', projectId: 'p2', title: 'Resume parser', description: 'Parse PDF/DOCX resumes into structured JSON.', assigneeId: 'u6', createdBy: 'u11', priority: 'High', deadline: daysFromNow(-15), status: 'Completed', completedDaysAgo: 16, dependencies: ['k22'],
    evidence: [evidence('u6', 'parser-results.csv', 16, { type: 'text/csv', size: 56000 })] }),
  task({ id: 'k24', projectId: 'p2', title: 'Skill extraction NLP model', description: 'Train an NER model to extract skills and experience.', assigneeId: 'u5', createdBy: 'u11', priority: 'Critical', deadline: daysFromNow(4), status: 'In Progress', dependencies: ['k22'],
    subtasks: [sub('Baseline with spaCy', true), sub('Fine-tune model', false), sub('Evaluate F1', false)],
    comments: [comment('u13', 'Report precision and recall separately, please.', 2)] }),
  task({ id: 'k25', projectId: 'p2', title: 'Candidate ranking algorithm', description: 'Rank candidates using cosine similarity with JD embeddings.', assigneeId: 'u5', createdBy: 'u11', priority: 'High', deadline: daysFromNow(12), status: 'To Do', dependencies: ['k24'] }),
  task({ id: 'k26', projectId: 'p2', title: 'Recruiter dashboard UI', description: 'Dashboard with shortlist, filters and candidate cards.', assigneeId: 'u7', createdBy: 'u11', priority: 'Medium', deadline: daysFromNow(8), status: 'In Progress',
    subtasks: [sub('Layout', true), sub('Candidate card', true), sub('Filters', false)] }),
  task({ id: 'k27', projectId: 'p2', title: 'REST API layer', description: 'FastAPI endpoints for upload, parse and rank.', assigneeId: 'u6', createdBy: 'u11', priority: 'High', deadline: daysFromNow(-2), status: 'In Progress' }),
  task({ id: 'k28', projectId: 'p2', title: 'Bias evaluation report', description: 'Evaluate ranking fairness across gender and college tiers.', assigneeId: 'u11', createdBy: 'u11', priority: 'Medium', deadline: daysFromNow(20), status: 'To Do' }),
  task({ id: 'k29', projectId: 'p2', title: 'Upload & preview screen', description: 'Drag-and-drop upload with resume preview.', assigneeId: 'u7', createdBy: 'u11', priority: 'Medium', deadline: daysFromNow(-6), status: 'Completed', completedDaysAgo: 7,
    evidence: [evidence('u7', 'upload-screen.png', 7, { type: 'image/png', size: 640000 })] }),

  // ---------- p3 IoT Smart Irrigation (completed) ----------
  task({ id: 'k31', projectId: 'p3', title: 'Sensor selection & circuit design', assigneeId: 'u3', createdBy: 'u10', priority: 'High', deadline: daysFromNow(-180), status: 'Completed', completedDaysAgo: 182, evidence: [evidence('u3', 'circuit-diagram.pdf', 182, { review: 'Approved' })] }),
  task({ id: 'k32', projectId: 'p3', title: 'Microcontroller firmware', assigneeId: 'u3', createdBy: 'u10', priority: 'Critical', deadline: daysFromNow(-160), status: 'Completed', completedDaysAgo: 161, dependencies: ['k31'], subtasks: [sub('Read moisture sensor', true), sub('Valve control', true)] }),
  task({ id: 'k33', projectId: 'p3', title: 'MQTT data pipeline', assigneeId: 'u1', createdBy: 'u10', priority: 'High', deadline: daysFromNow(-150), status: 'Completed', completedDaysAgo: 151, dependencies: ['k32'] }),
  task({ id: 'k34', projectId: 'p3', title: 'Usage dashboard', assigneeId: 'u1', createdBy: 'u10', priority: 'Medium', deadline: daysFromNow(-130), status: 'Completed', completedDaysAgo: 131, evidence: [evidence('u1', 'dashboard.png', 131, { type: 'image/png', review: 'Approved' })] }),
  task({ id: 'k35', projectId: 'p3', title: 'Field testing in campus garden', assigneeId: 'u4', createdBy: 'u10', priority: 'High', deadline: daysFromNow(-115), status: 'Completed', completedDaysAgo: 116, evidence: [evidence('u4', 'field-test-report.pdf', 116, { review: 'Approved' })] }),
  task({ id: 'k36', projectId: 'p3', title: 'Final report & presentation', assigneeId: 'u2', createdBy: 'u10', priority: 'High', deadline: daysFromNow(-102), status: 'Completed', completedDaysAgo: 103, evidence: [evidence('u2', 'Final_Report_Irrigation.pdf', 103, { review: 'Approved', reviewComment: 'Excellent documentation.' })] }),
  task({ id: 'k37', projectId: 'p3', title: 'Project planning & coordination', assigneeId: 'u10', createdBy: 'u10', priority: 'Medium', deadline: daysFromNow(-190), status: 'Completed', completedDaysAgo: 191 }),

  // ---------- p4 E-Library ----------
  task({ id: 'k41', projectId: 'p4', title: 'Catalogue database', assigneeId: 'u8', createdBy: 'u12', priority: 'High', deadline: daysFromNow(-60), status: 'Completed', completedDaysAgo: 61 }),
  task({ id: 'k42', projectId: 'p4', title: 'Search & filter UI', assigneeId: 'u9', createdBy: 'u12', priority: 'High', deadline: daysFromNow(-45), status: 'Completed', completedDaysAgo: 46, evidence: [evidence('u9', 'search-ui.png', 46, { type: 'image/png', review: 'Approved', reviewer: 'u14' })] }),
  task({ id: 'k43', projectId: 'p4', title: 'Issue / return workflow', assigneeId: 'u8', createdBy: 'u12', priority: 'Critical', deadline: daysFromNow(-30), status: 'Completed', completedDaysAgo: 31 }),
  task({ id: 'k44', projectId: 'p4', title: 'Fine calculation module', assigneeId: 'u8', createdBy: 'u12', priority: 'Medium', deadline: daysFromNow(-18), status: 'Completed', completedDaysAgo: 19 }),
  task({ id: 'k45', projectId: 'p4', title: 'E-book reader', assigneeId: 'u9', createdBy: 'u12', priority: 'Medium', deadline: daysFromNow(3), status: 'In Progress' }),
  task({ id: 'k46', projectId: 'p4', title: 'User manual & report', assigneeId: 'u12', createdBy: 'u12', priority: 'Medium', deadline: daysFromNow(8), status: 'To Do' }),
  task({ id: 'k47', projectId: 'p4', title: 'Requirement gathering', assigneeId: 'u12', createdBy: 'u12', priority: 'High', deadline: daysFromNow(-70), status: 'Completed', completedDaysAgo: 71 }),
];

/** Build activity history from task data so history always matches tasks. */
function buildActivities() {
  const list = [];
  let n = 0;
  const add = (o) => list.push({ id: `a${(n += 1)}`, ...o });
  projects.forEach((p) => add({ userId: p.createdBy, projectId: p.id, type: 'project', message: `created project “${p.title}”`, createdAt: p.createdAt }));
  tasks.forEach((t) => {
    add({ userId: t.createdBy, projectId: t.projectId, taskId: t.id, type: 'task', message: `created task “${t.title}”`, createdAt: t.createdAt });
    if (t.status === 'In Progress' || t.status === 'Completed') {
      add({ userId: t.assigneeId, projectId: t.projectId, taskId: t.id, type: 'status', message: `moved “${t.title}” to In Progress`, createdAt: t.completedAt ? new Date(new Date(t.completedAt).getTime() - 4 * 86400000).toISOString() : t.updatedAt });
    }
    if (t.completedAt) add({ userId: t.assigneeId, projectId: t.projectId, taskId: t.id, type: 'complete', message: `completed “${t.title}”`, createdAt: t.completedAt });
    t.subtasks.filter((s) => s.done && !t.completedAt).forEach((s, i) => add({ userId: t.assigneeId, projectId: t.projectId, taskId: t.id, type: 'subtask', message: `completed subtask “${s.title}”`, createdAt: dateTimeFromNow(-(i * 2 + 1), -1) }));
    t.evidence.forEach((e) => {
      add({ userId: e.uploadedBy, projectId: t.projectId, taskId: t.id, type: 'evidence', message: `uploaded evidence “${e.name}”`, createdAt: e.uploadedAt });
      if (e.reviewedBy) add({ userId: e.reviewedBy, projectId: t.projectId, taskId: t.id, type: 'review', message: `marked evidence “${e.name}” as ${e.reviewStatus}`, createdAt: new Date(new Date(e.uploadedAt).getTime() + 86400000).toISOString() });
    });
    t.comments.forEach((c) => add({ userId: c.userId, projectId: t.projectId, taskId: t.id, type: 'comment', message: `commented on “${t.title}”`, createdAt: c.createdAt }));
  });
  teams.forEach((tm) => {
    const pid = projects.find((p) => p.teamId === tm.id && p.status !== 'Completed')?.id;
    tm.members.filter((m) => m.userId !== tm.leaderId).forEach((m) => add({ userId: tm.leaderId, projectId: pid, type: 'team', message: `added a member to ${tm.name} as ${m.role}`, createdAt: m.joinedAt }));
  });
  return list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

const notifications = [
  { userId: 'u1', title: 'Deadline approaching', message: '“Campus map integration” is due in 5 days.', type: 'deadline', link: 'tasks/k5', createdAt: dateTimeFromNow(0, -3) },
  { userId: 'u1', title: 'Task overdue', message: '“Feedback form & ratings” passed its deadline.', type: 'overdue', link: 'tasks/k12', createdAt: dateTimeFromNow(0, -5) },
  { userId: 'u1', title: 'New comment', message: 'Ananya Iyer commented on “Campus map integration”.', type: 'comment', link: 'tasks/k5', createdAt: dateTimeFromNow(-1) },
  { userId: 'u1', title: 'Evidence approved', message: 'Dr. Kavitha Rao approved “notice-board-pr-link.txt”.', type: 'review', link: 'tasks/k7', createdAt: dateTimeFromNow(-10), read: true },
  { userId: 'u1', title: 'Task assigned', message: 'You were assigned “Feedback form & ratings”.', type: 'assign', link: 'tasks/k12', createdAt: dateTimeFromNow(-14), read: true },
  { userId: 'u10', title: 'Task overdue', message: '“Accessibility audit” (Priya Nair) is 3 days overdue.', type: 'overdue', link: 'tasks/k8', createdAt: dateTimeFromNow(0, -2) },
  { userId: 'u10', title: 'Evidence uploaded', message: 'Aarav Sharma uploaded “map-progress-screenshot.png”.', type: 'evidence', link: 'tasks/k5', createdAt: dateTimeFromNow(-1) },
  { userId: 'u10', title: 'Evidence needs revision', message: 'Dr. Kavitha Rao requested changes on “auth-module-demo.mp4”.', type: 'review', link: 'tasks/k4', createdAt: dateTimeFromNow(-19) },
  { userId: 'u10', title: 'Task blocked', message: '“Push notifications for events” is marked Blocked.', type: 'blocked', link: 'tasks/k13', createdAt: dateTimeFromNow(-3), read: true },
  { userId: 'u13', title: 'Evidence awaiting review', message: '3 evidence files from Team Alpha and Team Beta are waiting for your review.', type: 'evidence', link: 'evidence', createdAt: dateTimeFromNow(0, -4) },
  { userId: 'u13', title: 'Overdue tasks', message: 'Team Beta has an overdue task: “REST API layer”.', type: 'overdue', link: 'tasks/k27', createdAt: dateTimeFromNow(-1) },
  { userId: 'u13', title: 'Project completed', message: 'Team Alpha completed “IoT Smart Irrigation System”.', type: 'complete', link: 'completion', createdAt: dateTimeFromNow(-101), read: true },
  { userId: 'u3', title: 'Evidence needs revision', message: 'Please show the password reset email in the demo.', type: 'review', link: 'tasks/k4', createdAt: dateTimeFromNow(-19) },
  { userId: 'u2', title: 'Task overdue', message: '“Accessibility audit” passed its deadline.', type: 'overdue', link: 'tasks/k8', createdAt: dateTimeFromNow(0, -6) },
  { userId: 'u11', title: 'Task overdue', message: '“REST API layer” (Meera Joshi) is overdue.', type: 'overdue', link: 'tasks/k27', createdAt: dateTimeFromNow(0, -6) },
].map((nt, i) => ({ id: `n${i + 1}`, read: false, ...nt }));

// ---------------------------------------------------------------------------
// Project review meetings (Review 0 … Final Review) and panel suggestions – seed version 2
// ---------------------------------------------------------------------------
const att = (id, name, size, uploadedBy, daysAgo, kind = 'Presentation') => ({
  id, name, size, type: name.endsWith('.pdf') ? 'application/pdf' : name.endsWith('.pptx') ? 'application/vnd.openxmlformats-officedocument.presentationml.presentation' : 'application/octet-stream',
  kind, uploadedBy, uploadedAt: dateTimeFromNow(-daysAgo), stored: false,
});
const marks = (pairs) => pairs.map(([userId, score]) => ({ userId, score }));
/** One evaluation section entry: panel (one per panel member), guide or coordinator – each with its own marks and comments. */
const ev = (section, evaluatorId, pairs, comments, daysAgo) => ({
  id: `ev-${section}-${evaluatorId}-${daysAgo}`, section, evaluatorId, marks: marks(pairs), comments, updatedBy: evaluatorId, updatedAt: dateTimeFromNow(-daysAgo),
});
const shift = (pairs, d, max) => pairs.map(([u, n]) => [u, Math.max(0, Math.min(max, n + d))]);

const reviewSeed = [
  {
    id: 'r1', projectId: 'p1', stage: 'Review 0', status: 'Completed', date: daysFromNow(-55), mode: 'Offline', venue: 'Seminar Hall 2',
    panelIds: ['u18', 'u19'], externalPanel: [], maxMarks: 10,
    evaluations: [
      ev('panel', 'u18', [['u10', 9], ['u1', 8], ['u2', 8], ['u3', 7], ['u4', 7]], 'Problem statement is clear and relevant to the campus. Literature survey needs two more recent papers on indoor positioning.', 55),
      ev('panel', 'u19', shift([['u10', 9], ['u1', 8], ['u2', 8], ['u3', 7], ['u4', 7]], -1, 10), 'Agree with the panel. Presentation was clear; answers on testing were weak.', 55),
      ev('guide', 'u13', shift([['u10', 9], ['u1', 8], ['u2', 8], ['u3', 7], ['u4', 7]], 1, 10), 'Clear motivation and a realistic plan. Keep the scope to the two main buildings first.', 55),
      ev('coordinator', 'u17', [['u10', 9], ['u1', 8], ['u2', 8], ['u3', 7], ['u4', 7]], 'Approved for the next stage. Literature survey to be extended before Review 1.', 55),
    ],
    dateRequest: null,
    requirementChanges: [
      { id: 'rc1', text: 'Add at least two recent papers (2023+) on indoor positioning to the survey', done: true },
      { id: 'rc2', text: 'Include wheelchair-accessible routes as a core objective, not an extension', done: true },
    ],
    attachments: [att('ra1', 'review0-abstract.pdf', 284000, 'u10', 56, 'Abstract'), att('ra2', 'review0-slides.pptx', 2310000, 'u10', 56)],
    summary: 'Topic approved. Team to strengthen the literature survey and treat accessibility as a primary objective.',
    createdBy: 'u13', createdAt: dateTimeFromNow(-58), updatedAt: dateTimeFromNow(-55),
  },
  {
    id: 'r2', projectId: 'p1', stage: 'Review 1', status: 'Completed', date: daysFromNow(-21), mode: 'Offline', venue: 'Seminar Hall 2',
    panelIds: ['u18', 'u19'], externalPanel: ['Mr. Sanjay Rao (Industry, MapTech)'], maxMarks: 20,
    evaluations: [
      ev('panel', 'u18', [['u10', 17], ['u1', 16], ['u2', 15], ['u3', 14], ['u4', 13]], 'Good design documents and a working map prototype. Route-finding is not demonstrated yet. Backend API contracts should be documented.', 21),
      ev('panel', 'u19', shift([['u10', 17], ['u1', 16], ['u2', 15], ['u3', 14], ['u4', 13]], -1, 20), 'Agree with the panel. Presentation was clear; answers on testing were weak.', 21),
      ev('guide', 'u13', shift([['u10', 17], ['u1', 16], ['u2', 15], ['u3', 14], ['u4', 13]], 1, 20), 'Steady progress since Review 0. The team should demo route-finding next, not slides.', 21),
      ev('coordinator', 'u17', [['u10', 17], ['u1', 16], ['u2', 15], ['u3', 14], ['u4', 13]], 'Design documents are on time. API documentation is pending.', 21),
    ],
    dateRequest: null,
    requirementChanges: [
      { id: 'rc3', text: 'Document the REST API contracts (OpenAPI) before Review 2', done: false },
      { id: 'rc4', text: 'Demonstrate indoor route-finding between at least two buildings', done: false },
      { id: 'rc5', text: 'Replace the event board mock data with the department notice feed', done: true },
    ],
    attachments: [att('ra3', 'review1-design-document.pdf', 1840000, 'u10', 22, 'Report'), att('ra4', 'review1-slides.pdf', 3120000, 'u10', 22)],
    summary: '60% of the design is complete. Panel expects route-finding and API documentation at Review 2.',
    createdBy: 'u13', createdAt: dateTimeFromNow(-25), updatedAt: dateTimeFromNow(-20),
  },
  {
    id: 'r3', projectId: 'p1', stage: 'Review 2', status: 'Scheduled', date: daysFromNow(9), mode: 'Offline', venue: 'Seminar Hall 2',
    panelIds: ['u18', 'u19'], externalPanel: [], maxMarks: 30, evaluations: [], dateRequest: null, requirementChanges: [], attachments: [], summary: '',
    createdBy: 'u10', createdAt: dateTimeFromNow(-4), updatedAt: dateTimeFromNow(-4),
  },
  {
    id: 'r4', projectId: 'p2', stage: 'Review 0', status: 'Completed', date: daysFromNow(-40), mode: 'Online', venue: 'Google Meet',
    panelIds: ['u18'], externalPanel: [], maxMarks: 10,
    evaluations: [
      ev('panel', 'u18', [['u11', 8], ['u5', 9], ['u6', 7], ['u7', 7]], 'Scope is broad. Bias evaluation is a strong differentiator – keep it.', 40),
      ev('guide', 'u13', shift([['u11', 8], ['u5', 9], ['u6', 7], ['u7', 7]], 1, 10), 'Good proposal. The fairness metric needs a clear definition.', 40),
      ev('coordinator', 'u17', [['u11', 8], ['u5', 9], ['u6', 7], ['u7', 7]], 'Approved with the reduced scope suggested by the panel.', 40),
    ],
    dateRequest: null,
    requirementChanges: [{ id: 'rc6', text: 'Limit the first release to software-engineering job descriptions', done: true }],
    attachments: [att('ra5', 'review0-proposal.pdf', 412000, 'u11', 41, 'Abstract')],
    summary: 'Approved with reduced scope. Fairness evaluation to remain in the plan.',
    createdBy: 'u13', createdAt: dateTimeFromNow(-42), updatedAt: dateTimeFromNow(-40),
  },
  {
    id: 'r5', projectId: 'p2', stage: 'Review 1', status: 'Scheduled', date: daysFromNow(5), mode: 'Online', venue: 'Google Meet',
    panelIds: ['u18'], externalPanel: [], maxMarks: 20, evaluations: [], dateRequest: null, requirementChanges: [], attachments: [], summary: '',
    createdBy: 'u13', createdAt: dateTimeFromNow(-6), updatedAt: dateTimeFromNow(-6),
  },
  {
    id: 'r6', projectId: 'p4', stage: 'Review 0', status: 'Completed', date: daysFromNow(-75), mode: 'Offline', venue: 'Lab 4',
    panelIds: ['u19'], externalPanel: [], maxMarks: 10,
    evaluations: [
      ev('panel', 'u19', [['u12', 8], ['u8', 8], ['u9', 7]], 'Well-understood domain. Fine rules must follow the library policy document.', 75),
      ev('guide', 'u14', shift([['u12', 8], ['u8', 8], ['u9', 7]], 1, 10), 'Sound plan with a clear module split between the three members.', 75),
      ev('coordinator', 'u17', [['u12', 8], ['u8', 8], ['u9', 7]], 'Approved.', 75),
    ],
    dateRequest: null,
    requirementChanges: [{ id: 'rc7', text: 'Use the official library fine policy for calculations', done: true }],
    attachments: [att('ra6', 'review0-abstract.pdf', 198000, 'u12', 76, 'Abstract')],
    summary: 'Approved.',
    createdBy: 'u14', createdAt: dateTimeFromNow(-77), updatedAt: dateTimeFromNow(-75),
  },
  {
    id: 'r7', projectId: 'p4', stage: 'Review 1', status: 'Completed', date: daysFromNow(-30), mode: 'Offline', venue: 'Lab 4',
    panelIds: ['u19'], externalPanel: [], maxMarks: 20,
    evaluations: [
      ev('panel', 'u19', [['u12', 15], ['u8', 16], ['u9', 12]], 'Issue/return workflow works. The e-book reader is behind schedule.', 30),
      ev('guide', 'u14', shift([['u12', 15], ['u8', 16], ['u9', 12]], 1, 20), 'Issue/return is solid. E-book reader must be prioritised now.', 30),
      ev('coordinator', 'u17', [['u12', 15], ['u8', 16], ['u9', 12]], 'Acceptable progress. E-book reader is the main risk.', 30),
    ],
    dateRequest: null,
    requirementChanges: [{ id: 'rc8', text: 'Show a working e-book reader before the final review', done: false }],
    attachments: [att('ra7', 'review1-progress-report.pdf', 960000, 'u12', 31, 'Report')],
    summary: 'Progress acceptable. E-book reader is the main risk for the final review.',
    createdBy: 'u14', createdAt: dateTimeFromNow(-32), updatedAt: dateTimeFromNow(-30),
  },
  {
    id: 'r8', projectId: 'p4', stage: 'Final Review', status: 'Scheduled', date: daysFromNow(12), mode: 'Offline', venue: 'Seminar Hall 1',
    panelIds: ['u19'], externalPanel: [], maxMarks: 50, evaluations: [], dateRequest: null, requirementChanges: [], attachments: [], summary: '',
    createdBy: 'u17', createdAt: dateTimeFromNow(-2), updatedAt: dateTimeFromNow(-2),
  },
  {
    id: 'r9', projectId: 'p2', stage: 'Review 2', status: 'Requested', date: daysFromNow(24), mode: 'Online', venue: '',
    panelIds: ['u18'], externalPanel: [], maxMarks: 30, evaluations: [], requirementChanges: [], attachments: [], summary: '',
    dateRequest: { date: daysFromNow(24), note: 'The model evaluation results will be ready by then. Any afternoon that week works for us.', requestedBy: 'u11', requestedAt: dateTimeFromNow(-1) },
    createdBy: 'u11', createdAt: dateTimeFromNow(-1), updatedAt: dateTimeFromNow(-1),
  },
];

const suggestionSeed = [
  { id: 'sg1', projectId: 'p1', teamId: 't1', authorId: 'u18', visibility: 'team', recipientId: null, text: 'For Review 2, show a live demo of the route between the library and the CSE block rather than screenshots.', createdAt: dateTimeFromNow(-3), acknowledged: false },
  { id: 'sg2', projectId: 'p1', teamId: 't1', authorId: 'u18', visibility: 'leader', recipientId: 'u10', text: 'Several tasks are overdue. Please rebalance the work so the accessibility audit is not blocking the release.', createdAt: dateTimeFromNow(-2), acknowledged: false },
  { id: 'sg3', projectId: 'p1', teamId: 't1', authorId: 'u19', visibility: 'member', recipientId: 'u3', text: 'Rahul – keep the API contract in an OpenAPI file in the repository; the panel will ask for it.', createdAt: dateTimeFromNow(-1), acknowledged: false },
  { id: 'sg4', projectId: 'p2', teamId: 't2', authorId: 'u18', visibility: 'member', recipientId: 'u6', text: 'The REST API layer is overdue. Share a short plan with your leader on how you will close it this week.', createdAt: dateTimeFromNow(-1, -3), acknowledged: false },
];

const staffNotifications = [
  { userId: 'u17', title: 'Review scheduled', message: 'Final Review for “E-Library Management Portal” is scheduled.', type: 'review', link: 'reviews/r8', createdAt: dateTimeFromNow(-2) },
  { userId: 'u18', title: 'Upcoming review', message: 'Review 1 for “AI Resume Screening System” is in 5 days.', type: 'review', link: 'reviews/r5', createdAt: dateTimeFromNow(-1) },
  { userId: 'u10', title: 'Panel suggestion', message: 'Dr. Anil Kumar sent you a private suggestion.', type: 'suggestion', link: 'suggestions', createdAt: dateTimeFromNow(-2) },
  { userId: 'u3', title: 'Panel suggestion', message: 'Prof. Meenakshi Iyer sent you a suggestion.', type: 'suggestion', link: 'suggestions', createdAt: dateTimeFromNow(-1) },
].map((nt, i) => ({ id: `n-v2-${i + 1}`, read: false, ...nt }));

export const SEED_VERSION = 4; // 3: projects have their own guide (guideId) · 4: reviews have panel / guide / coordinator sections

/** Version-2 additions, used to upgrade a demo database saved by an older version without losing user changes. */
export function buildV2Additions() {
  return {
    users: EXTRA_STAFF.map((u) => ({ ...u, password: PASSWORD, joinedAt: dateTimeFromNow(-120) })),
    panelIds: Object.fromEntries(teams.map((t) => [t.id, t.panelIds])),
    reviews: structuredClone(reviewSeed),
    suggestions: structuredClone(suggestionSeed),
    notifications: structuredClone(staffNotifications),
  };
}

/** Version-4 sample reviews (three evaluation sections), used to upgrade an older demo database. */
export const buildV4Reviews = () => structuredClone(reviewSeed);

export function buildSeed() {
  return {
    version: SEED_VERSION,
    reviews: structuredClone(reviewSeed),
    suggestions: structuredClone(suggestionSeed),
    users: structuredClone(users),
    teams: structuredClone(teams),
    projects: structuredClone(projects),
    tasks: structuredClone(tasks),
    activities: buildActivities(),
    notifications: [...structuredClone(staffNotifications), ...structuredClone(notifications)],
  };
}
