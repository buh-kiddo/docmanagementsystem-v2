import axios from 'axios';

// In development Vite proxies /api to the backend (see vite.config.js);
// in production the backend serves the app itself.
export const API_BASE_URL = import.meta.env.VITE_API_URL || '/api';

const http = axios.create({ baseURL: API_BASE_URL });

const clearStoredLogin = () => {
  localStorage.removeItem('token');
  localStorage.removeItem('user');
};

http.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// An expired or ended session sends the user back to the start page.
const AUTH_ENDPOINTS = ['/login', '/me/password'];
http.interceptors.response.use(
  (response) => response,
  (error) => {
    const url = error.config?.url || '';
    if (error.response?.status === 401 && !AUTH_ENDPOINTS.includes(url)) {
      clearStoredLogin();
      if (window.location.pathname !== '/') window.location.assign('/');
    }
    return Promise.reject(error);
  }
);

const data = (request) => request.then((response) => response.data);
const get = (url, config) => data(http.get(url, config));
const post = (url, body, config) => data(http.post(url, body, config));
const put = (url, body, config) => data(http.put(url, body, config));
const del = (url) => data(http.delete(url));

/** Server error message for display, with a fallback. */
export const errorMessage = (error, fallback = 'Something went wrong') =>
  error?.response?.data?.message || fallback;

function saveBlob(response, fallbackName) {
  const disposition = response.headers['content-disposition'] || '';
  const match = disposition.match(/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i);
  const url = URL.createObjectURL(response.data);
  const link = document.createElement('a');
  link.href = url;
  link.download = match ? decodeURIComponent(match[1]) : fallbackName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/** Downloads a file; blob responses need their error message read back as JSON. */
async function download(url, fallbackName) {
  try {
    saveBlob(await http.get(url, { responseType: 'blob' }), fallbackName);
  } catch (error) {
    let message = 'Download failed';
    try {
      message = JSON.parse(await error.response.data.text()).message || message;
    } catch {
      // Not a JSON error body; keep the generic message.
    }
    throw new Error(message);
  }
}

export const authAPI = {
  login: (username, password) => post('/login', { username, password }),
  logout: async () => {
    try {
      if (localStorage.getItem('token')) await post('/logout');
    } catch {
      // The session may already be gone on the server; the local logout still applies.
    }
    clearStoredLogin();
  },
  changePassword: (currentPassword, newPassword) => put('/me/password', { currentPassword, newPassword }),
  getMe: () => get('/me'),
  updateMe: (changes) => put('/me', changes),
  uploadSignature: (file) => {
    const form = new FormData();
    form.append('signature', file);
    return post('/me/signature', form);
  },
  deleteSignature: () => del('/me/signature'),
  /** Object URL of the user's signature image, or null when none is uploaded. */
  signatureUrl: async () => {
    try {
      const response = await http.get('/me/signature', { responseType: 'blob' });
      return URL.createObjectURL(response.data);
    } catch {
      return null;
    }
  },
  getCurrentUser: () => JSON.parse(localStorage.getItem('user') || 'null')
};

export const companyAPI = {
  getAll: () => get('/companies'),
  getMine: () => get('/my-company'),
  getCurrencies: () => get('/companies/currencies'),
  create: (formData) => post('/companies', formData),
  update: (id, formData) => put(`/companies/${id}`, formData),
  delete: (id) => del(`/companies/${id}`),
  logoUrl: (logo) => (logo ? `/uploads/logos/${encodeURIComponent(logo)}` : null)
};

export const userAPI = {
  getAll: () => get('/users'),
  create: (user) => post('/users', user),
  update: (id, user) => put(`/users/${id}`, user),
  delete: (id) => del(`/users/${id}`),
  resetPassword: (id, newPassword) => put(`/users/${id}/reset-password`, { newPassword }),
  toggleStatus: (id) => put(`/users/${id}/toggle-status`)
};

export const clientAPI = {
  getAll: (search = '') => get('/clients', { params: search ? { search } : {} }),
  create: (client) => post('/clients', client),
  update: (id, client) => put(`/clients/${id}`, client),
  delete: (id) => del(`/clients/${id}`)
};

export const documentAPI = {
  getAll: () => get('/documents'),
  getTypes: () => get('/documents/types'),
  create: (formData) => post('/documents', formData),
  update: (id, formData) => put(`/documents/${id}`, formData),
  delete: (id) => del(`/documents/${id}`),
  addComment: (id, comment) => post(`/documents/${id}/comments`, { comment }),
  toggleFavorite: (id) => post(`/documents/${id}/favorite`),
  shareDocument: (id, userIds) => post(`/documents/${id}/share`, { userIds }),
  getVersions: (id) => get(`/documents/${id}/versions`),
  updateWorkflow: (id, workflow, assignedTo, dueDate) =>
    put(`/documents/${id}/workflow`, { workflow, assignedTo, dueDate }),
  submitForApproval: (id) => post(`/documents/${id}/submit`),
  approve: (id, comment) => post(`/documents/${id}/approve`, { comment }),
  reject: (id, comment) => post(`/documents/${id}/reject`, { comment }),
  compareVersion: (id, version) => get(`/documents/${id}/versions/${version}/compare`),
  email: (id, message) => post(`/documents/${id}/email`, message),
  getEmails: (id) => get(`/documents/${id}/emails`),
  downloadPDF: (id) => download(`/documents/${id}/pdf`, 'document.pdf'),
  downloadFile: (id, name) => download(`/documents/${id}/file`, name || 'attachment')
};

export const approvalAPI = {
  getPending: () => get('/approvals/pending'),
  getWorkflows: () => get('/approvals/workflows'),
  createWorkflow: (workflow) => post('/approvals/workflows', workflow),
  updateWorkflow: (id, workflow) => put(`/approvals/workflows/${id}`, workflow),
  deleteWorkflow: (id) => del(`/approvals/workflows/${id}`)
};

export const taskAPI = {
  getAll: (params = {}) => get('/tasks', { params }),
  create: (task) => post('/tasks', task),
  update: (id, changes) => put(`/tasks/${id}`, changes),
  delete: (id) => del(`/tasks/${id}`)
};

export const notificationAPI = {
  getAll: () => get('/notifications'),
  markRead: (id) => post(`/notifications/${id}/read`),
  markAllRead: () => post('/notifications/read-all')
};

export const reportAPI = {
  getSummary: (from, to) => get('/reports/summary', { params: { from, to } })
};

export const securityAPI = {
  getAuditLogs: () => get('/admin/audit-logs'),
  getLoginAttempts: () => get('/admin/login-attempts'),
  getActiveSessions: () => get('/admin/active-sessions'),
  terminateSession: (sessionId) => del(`/admin/sessions/${sessionId}`)
};

export const systemAPI = {
  getStats: () => get('/admin/system-stats'),
  cleanupData: (type) => post('/admin/cleanup-data', { type }),
  exportData: () => get('/admin/export-data'),
  getSettings: () => get('/admin/system-settings'),
  updateSettings: (settings) => put('/admin/system-settings', settings),
  createBackup: () => post('/admin/system-backup'),
  restoreBackup: (backup) => post('/admin/system-restore', { backup }),
  getHealth: () => get('/admin/system-health'),
  testEmail: (to) => post('/admin/test-email', { to }),
  getBackups: () => get('/admin/backups'),
  createDatabaseBackup: () => post('/admin/backups'),
  downloadBackup: (name) => download(`/admin/backups/${encodeURIComponent(name)}`, name)
};
