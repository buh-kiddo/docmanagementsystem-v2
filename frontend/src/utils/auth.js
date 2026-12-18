import axios from 'axios';

// Relative address: in development the React dev server passes /api on to the
// backend (see "proxy" in package.json); in production both share one server.
// Set REACT_APP_API_URL to point somewhere else.
export const API_BASE_URL = process.env.REACT_APP_API_URL || '/api';

const clearLogin = () => {
  localStorage.removeItem('token');
  localStorage.removeItem('user');
};

// Send the login token with every request
axios.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// If the server says the login has expired or was ended, go back to the start page
axios.interceptors.response.use(
  (response) => response,
  (error) => {
    const url = error.config?.url || '';
    if (error.response?.status === 401 && !url.endsWith('/login') && !url.endsWith('/me/password')) {
      clearLogin();
      if (window.location.pathname !== '/') window.location.href = '/';
    }
    return Promise.reject(error);
  }
);

// Save a file the server sends back (used for PDFs and attachments)
const saveBlob = (response, fallbackName) => {
  const disposition = response.headers['content-disposition'] || '';
  const match = disposition.match(/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i);
  const filename = match ? decodeURIComponent(match[1]) : fallbackName;
  const url = URL.createObjectURL(response.data);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
};

// Turn an error from a blob download into a readable message
const blobErrorMessage = async (error, fallback) => {
  try {
    const text = await error.response.data.text();
    return JSON.parse(text).message || fallback;
  } catch (_) {
    return fallback;
  }
};

export const authAPI = {
  login: async (username, password) => {
    const response = await axios.post(`${API_BASE_URL}/login`, { username, password });
    return response.data;
  },
  
  logout: async () => {
    try {
      if (localStorage.getItem('token')) await axios.post(`${API_BASE_URL}/logout`);
    } catch (_) {
      // Already logged out on the server; nothing else to do
    }
    clearLogin();
  },

  changePassword: async (currentPassword, newPassword) => {
    const response = await axios.put(`${API_BASE_URL}/me/password`, { currentPassword, newPassword });
    return response.data;
  },
  
  getCurrentUser: () => {
    const user = localStorage.getItem('user');
    return user ? JSON.parse(user) : null;
  },
  
  isAuthenticated: () => {
    return !!localStorage.getItem('token');
  }
};

export const companyAPI = {
  getAll: async () => {
    const response = await axios.get(`${API_BASE_URL}/companies`);
    return response.data;
  },

  // The company of the logged-in manager or user
  getMine: async () => {
    const response = await axios.get(`${API_BASE_URL}/my-company`);
    return response.data;
  },

  logoUrl: (logo) => (logo ? `/uploads/logos/${encodeURIComponent(logo)}` : null),
  
  create: async (formData) => {
    const response = await axios.post(`${API_BASE_URL}/companies`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    });
    return response.data;
  },
  
  update: async (id, formData) => {
    const response = await axios.put(`${API_BASE_URL}/companies/${id}`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    });
    return response.data;
  },
  
  delete: async (id) => {
    const response = await axios.delete(`${API_BASE_URL}/companies/${id}`);
    return response.data;
  }
};

export const userAPI = {
  getAll: async () => {
    const response = await axios.get(`${API_BASE_URL}/users`);
    return response.data;
  },
  
  create: async (user) => {
    const response = await axios.post(`${API_BASE_URL}/users`, user);
    return response.data;
  },
  
  update: async (id, user) => {
    const response = await axios.put(`${API_BASE_URL}/users/${id}`, user);
    return response.data;
  },
  
  delete: async (id) => {
    const response = await axios.delete(`${API_BASE_URL}/users/${id}`);
    return response.data;
  },
  
  resetPassword: async (id, newPassword) => {
    const response = await axios.put(`${API_BASE_URL}/users/${id}/reset-password`, { newPassword });
    return response.data;
  },
  
  toggleStatus: async (id) => {
    const response = await axios.put(`${API_BASE_URL}/users/${id}/toggle-status`);
    return response.data;
  }
};

export const securityAPI = {
  getAuditLogs: async () => {
    const response = await axios.get(`${API_BASE_URL}/audit-logs`);
    return response.data;
  },
  
  getLoginAttempts: async () => {
    const response = await axios.get(`${API_BASE_URL}/login-attempts`);
    return response.data;
  },
  
  getActiveSessions: async () => {
    const response = await axios.get(`${API_BASE_URL}/active-sessions`);
    return response.data;
  },
  
  terminateSession: async (sessionId) => {
    const response = await axios.delete(`${API_BASE_URL}/sessions/${sessionId}`);
    return response.data;
  }
};

export const systemAPI = {
  getStats: async () => {
    const response = await axios.get(`${API_BASE_URL}/system-stats`);
    return response.data;
  },
  
  cleanupData: async (type) => {
    const response = await axios.post(`${API_BASE_URL}/cleanup-data`, { type });
    return response.data;
  },
  
  exportData: async () => {
    const response = await axios.get(`${API_BASE_URL}/export-data`);
    return response.data;
  },
  
  getSettings: async () => {
    const response = await axios.get(`${API_BASE_URL}/system-settings`);
    return response.data;
  },
  
  updateSettings: async (settings) => {
    const response = await axios.put(`${API_BASE_URL}/system-settings`, settings);
    return response.data;
  },
  
  createBackup: async () => {
    const response = await axios.post(`${API_BASE_URL}/system-backup`);
    return response.data;
  },
  
  restoreBackup: async (backup) => {
    const response = await axios.post(`${API_BASE_URL}/system-restore`, { backup });
    return response.data;
  },
  
  getHealth: async () => {
    const response = await axios.get(`${API_BASE_URL}/system-health`);
    return response.data;
  }
};

export const documentAPI = {
  getAll: async () => {
    const response = await axios.get(`${API_BASE_URL}/documents`);
    return response.data;
  },
  
  create: async (formData) => {
    const response = await axios.post(`${API_BASE_URL}/documents`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    });
    return response.data;
  },
  
  delete: async (id) => {
    const response = await axios.delete(`${API_BASE_URL}/documents/${id}`);
    return response.data;
  },
  
  addComment: async (id, comment) => {
    const response = await axios.post(`${API_BASE_URL}/documents/${id}/comments`, { comment });
    return response.data;
  },
  
  toggleFavorite: async (id) => {
    const response = await axios.post(`${API_BASE_URL}/documents/${id}/favorite`);
    return response.data;
  },
  
  shareDocument: async (id, userIds) => {
    const response = await axios.post(`${API_BASE_URL}/documents/${id}/share`, { userIds });
    return response.data;
  },
  
  createVersion: async (id, formData) => {
    const response = await axios.post(`${API_BASE_URL}/documents/${id}/version`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    });
    return response.data;
  },
  
  updateWorkflow: async (id, workflow, assignedTo, dueDate) => {
    const response = await axios.put(`${API_BASE_URL}/documents/${id}/workflow`, {
      workflow, assignedTo, dueDate
    });
    return response.data;
  },
  
  getVersions: async (id) => {
    const response = await axios.get(`${API_BASE_URL}/documents/${id}/versions`);
    return response.data;
  },

  // Download the PDF. The login goes in the request header, never in the address.
  downloadPDF: async (id) => {
    try {
      const response = await axios.get(`${API_BASE_URL}/documents/${id}/pdf`, { responseType: 'blob' });
      saveBlob(response, 'document.pdf');
    } catch (error) {
      window.alert(await blobErrorMessage(error, 'Could not create the PDF'));
    }
  },

  // Download the file attached to a document
  downloadFile: async (id, name) => {
    try {
      const response = await axios.get(`${API_BASE_URL}/documents/${id}/file`, { responseType: 'blob' });
      saveBlob(response, name || 'attachment');
    } catch (error) {
      window.alert(await blobErrorMessage(error, 'Could not download the file'));
    }
  }
};

export const clientAPI = {
  getAll: async () => {
    const response = await axios.get(`${API_BASE_URL}/clients`);
    return response.data;
  },
  
  create: async (clientData) => {
    const response = await axios.post(`${API_BASE_URL}/clients`, clientData);
    return response.data;
  }
};