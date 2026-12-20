const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const isEmail = (v = '') => EMAIL_RE.test(v.trim());

export function validateLogin({ email, password }) {
  const e = {};
  if (!email?.trim()) e.email = 'Enter your email address.';
  else if (!isEmail(email)) e.email = 'Enter a valid email address, like name@college.edu.';
  if (!password) e.password = 'Enter your password.';
  return e;
}

export function validateSignup(v, existingEmails = []) {
  const e = {};
  if (!v.name?.trim() || v.name.trim().length < 3) e.name = 'Enter your full name (at least 3 characters).';
  if (!v.email?.trim()) e.email = 'Enter your email address.';
  else if (!isEmail(v.email)) e.email = 'Enter a valid email address.';
  else if (existingEmails.includes(v.email.trim().toLowerCase())) e.email = 'An account with this email already exists. Sign in instead.';
  if (!v.role) e.role = 'Choose how you will use TaskNest.';
  if (!v.department?.trim()) e.department = 'Enter your department.';
  if (!v.password || v.password.length < 6) e.password = 'Use at least 6 characters.';
  else if (!/\d/.test(v.password) || !/[a-zA-Z]/.test(v.password)) e.password = 'Use a mix of letters and numbers.';
  if (v.confirm !== v.password) e.confirm = 'Passwords do not match.';
  if (!v.agree) e.agree = 'Accept the terms to continue.';
  return e;
}

export function validateProject(v) {
  const e = {};
  if (!v.title?.trim() || v.title.trim().length < 4) e.title = 'Give the project a title of at least 4 characters.';
  if (!v.description?.trim() || v.description.trim().length < 20) e.description = 'Describe the project in at least 20 characters.';
  if (!v.teamId) e.teamId = 'Choose the team working on this project.';
  if (!v.guideId) e.guideId = 'Choose the faculty guide for this project.';
  if (!v.startDate) e.startDate = 'Choose a start date.';
  if (!v.endDate) e.endDate = 'Choose a submission date.';
  else if (v.startDate && v.endDate < v.startDate) e.endDate = 'The submission date must be after the start date.';
  if (!v.category) e.category = 'Choose a category.';
  return e;
}

export function validateTask(v) {
  const e = {};
  if (!v.projectId) e.projectId = 'Choose a project.';
  if (!v.title?.trim() || v.title.trim().length < 3) e.title = 'Give the task a title of at least 3 characters.';
  if (!v.assigneeId) e.assigneeId = 'Assign the task to a team member.';
  if (!v.priority) e.priority = 'Choose a priority.';
  if (!v.deadline) e.deadline = 'Choose a deadline.';
  return e;
}

export function validateTeam(v) {
  const e = {};
  if (!v.name?.trim() || v.name.trim().length < 3) e.name = 'Give the team a name of at least 3 characters.';
  if (!v.facultyId) e.facultyId = 'Choose a faculty guide.';
  return e;
}

export function validateMember(v, existingEmails = []) {
  const e = {};
  if (v.mode === 'existing') {
    if (!v.userId) e.userId = 'Choose a student to add.';
  } else {
    if (!v.name?.trim() || v.name.trim().length < 3) e.name = 'Enter the student’s full name.';
    if (!isEmail(v.email || '')) e.email = 'Enter a valid email address.';
    else if (existingEmails.includes(v.email.trim().toLowerCase())) e.email = 'This student already has an account. Use “Existing student” instead.';
  }
  if (!v.role) e.role = 'Assign a role.';
  return e;
}

export function validateProfile(v) {
  const e = {};
  if (!v.name?.trim() || v.name.trim().length < 3) e.name = 'Enter your full name.';
  if (!isEmail(v.email || '')) e.email = 'Enter a valid email address.';
  if (v.phone && !/^[+\d\s-]{7,15}$/.test(v.phone)) e.phone = 'Enter a valid phone number.';
  return e;
}
