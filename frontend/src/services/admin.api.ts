import axios from 'axios';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000/api';

const adminApi = axios.create({
  baseURL: `${API_URL}/admin`,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Interceptor para agregar token JWT a todas las peticiones
adminApi.interceptors.request.use((config) => {
  const token = localStorage.getItem('adminToken');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  // FormData: no fijar Content-Type — axios debe añadir el boundary del multipart
  if (config.data instanceof FormData) {
    delete config.headers['Content-Type'];
  }
  return config;
});

// Interceptor para manejar errores de autenticación
adminApi.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 || error.response?.status === 403) {
      // Token expirado o inválido
      localStorage.removeItem('adminToken');
      window.location.href = '/admin/login';
    }
    return Promise.reject(error);
  }
);

// Login
export const loginAdmin = async (password: string) => {
  const response = await axios.post(`${API_URL}/admin/login`, { password });
  const { token } = response.data;
  localStorage.setItem('adminToken', token);
  return response.data;
};

// Logout
export const logoutAdmin = () => {
  localStorage.removeItem('adminToken');
};

// Verificar si está autenticado
export const isAdminAuthenticated = (): boolean => {
  return !!localStorage.getItem('adminToken');
};

// Estadísticas
export const getStats = async () => {
  const response = await adminApi.get('/stats');
  return response.data;
};

export const getAnalyticsDashboard = async () => {
  const response = await adminApi.get('/analytics');
  return response.data;
};

export const getAnalyticsDiagnostics = async () => {
  const response = await adminApi.get('/analytics/diagnostics');
  return response.data;
};

// Perfiles
export const getAllProfiles = async () => {
  const response = await adminApi.get('/profiles');
  return response.data;
};

// Denuncias
export const getAllReports = async () => {
  const response = await adminApi.get('/reports');
  return response.data;
};

// Eliminar usuario
export const deleteUser = async (userId: string) => {
  const response = await adminApi.delete(`/users/${userId}`);
  return response.data;
};

// Eliminar denuncia
export const deleteReport = async (reportId: string) => {
  const response = await adminApi.delete(`/reports/${reportId}`);
  return response.data;
};

// Regenerar perfiles falsos
export const regenerateFakeProfiles = async () => {
  const response = await adminApi.post('/regenerate-fakes');
  return response.data;
};

// Eliminar perfiles falsos
export const deleteFakeProfiles = async () => {
  const response = await adminApi.post('/delete-fakes');
  return response.data;
};

// Exportar emails de todos los usuarios
export const exportEmails = async (): Promise<string> => {
  const response = await adminApi.get('/export-emails');
  return response.data.emails;
};

// Verificar manualmente el email de un usuario
export const verifyUserEmail = async (userId: string) => {
  const response = await adminApi.post(`/verify-user/${userId}`);
  return response.data;
};

// --- WhatsApp / Evolution API ---

export const getWhatsAppStats = async () => {
  const response = await adminApi.get('/whatsapp/stats');
  return response.data;
};

export const getWhatsAppCampaigns = async () => {
  const response = await adminApi.get('/whatsapp/campaigns');
  return response.data;
};

export const getWhatsAppCampaign = async (id: string) => {
  const response = await adminApi.get(`/whatsapp/campaigns/${id}`);
  return response.data;
};

export const uploadWhatsAppCampaignImage = async (file: File) => {
  const fd = new FormData();
  fd.append('image', file);
  const response = await adminApi.post('/whatsapp/campaigns/upload-image', fd);
  return response.data as {
    url: string;
    storagePath?: string;
    filename: string;
    size: number;
    mimetype: string;
  };
};

export const createWhatsAppCampaign = async (data: {
  name?: string;
  message: string;
  imageUrl?: string;
  source: string;
  phones?: string;
  delayMs?: number;
  instanceName?: string;
  instanceNames?: string[];
  messageVariants?: string[];
}) => {
  const response = await adminApi.post('/whatsapp/campaigns', data);
  return response.data;
};

export const cancelWhatsAppCampaign = async (id: string) => {
  const response = await adminApi.post(`/whatsapp/campaigns/${id}/cancel`);
  return response.data;
};

export const resumeWhatsAppCampaign = async (id: string) => {
  const response = await adminApi.post(`/whatsapp/campaigns/${id}/resume`);
  return response.data;
};

export const resetWhatsAppMessages = async () => {
  const response = await adminApi.post('/whatsapp/messages/reset');
  return response.data;
};

export const importWhatsAppContacts = async (phones: string) => {
  const response = await adminApi.post('/whatsapp/contacts/import', { phones });
  return response.data;
};

export const importWhatsAppContactsExcel = async (file: File) => {
  const fd = new FormData();
  fd.append('file', file);
  fd.append('source', 'excel');
  const response = await adminApi.post('/whatsapp/contacts/import-excel', fd);
  return response.data as {
    imported: number;
    updated: number;
    total: number;
    filename: string;
    contactCount: number;
  };
};

export const syncWhatsAppProfileContacts = async () => {
  const response = await adminApi.post('/whatsapp/contacts/sync-profiles');
  return response.data;
};

export const getWhatsAppContacts = async (page = 1, limit = 50) => {
  const response = await adminApi.get('/whatsapp/contacts', { params: { page, limit } });
  return response.data;
};

export const getWhatsAppInstances = async () => {
  const response = await adminApi.get('/whatsapp/instances');
  return response.data;
};

export const getWhatsAppRecipientCount = async (source: string, phones?: string) => {
  const response = await adminApi.get('/whatsapp/recipient-count', { params: { source, phones } });
  return response.data;
};

export const deleteWhatsAppContact = async (id: string) => {
  const response = await adminApi.delete(`/whatsapp/contacts/${id}`);
  return response.data;
};

export const sendWhatsAppTest = async (
  phone: string,
  message: string,
  instanceName?: string,
  imageUrl?: string
) => {
  const response = await adminApi.post('/whatsapp/test', { phone, message, instanceName, imageUrl });
  return response.data;
};

export const getWhatsAppSetupStatus = async () => {
  const response = await adminApi.get('/whatsapp/setup/status');
  return response.data;
};

export const createWhatsAppInstance = async (instanceName?: string) => {
  const response = await adminApi.post('/whatsapp/setup/create-instance', { instanceName });
  return response.data;
};

export const getWhatsAppQrCode = async (instanceName: string) => {
  const response = await adminApi.get('/whatsapp/setup/qrcode', { params: { instanceName } });
  return response.data;
};

export const getWhatsAppConnectionStatus = async (instanceName: string) => {
  const response = await adminApi.get('/whatsapp/setup/qrcode', {
    params: { instanceName, statusOnly: 'true' },
  });
  return response.data as {
    connected: boolean;
    owner?: string;
    state?: string;
    pairing?: boolean;
    pairingCode?: string | null;
  };
};

export const restartWhatsAppInstance = async (instanceName: string) => {
  const response = await adminApi.post('/whatsapp/setup/restart', { instanceName });
  return response.data;
};

export const connectWhatsAppSender = async (
  phone: string,
  instanceName = 'caperucitas',
  options?: { forceReset?: boolean; useQr?: boolean }
) => {
  const response = await adminApi.post('/whatsapp/setup/connect', {
    phone,
    instanceName,
    forceReset: options?.forceReset ?? false,
    useQr: options?.useQr ?? false,
  });
  return response.data as {
    pairingCode?: string;
    phone?: string;
    connected?: boolean;
    message?: string;
    qr?: { base64?: string };
  };
};

export const requestWhatsAppPairingCode = connectWhatsAppSender;

export const reconnectWhatsAppSession = async (instanceName = 'caperucitas') => {
  const response = await adminApi.post('/whatsapp/setup/reconnect', { instanceName });
  return response.data;
};

export default adminApi;


// ---------- Telegram (promociones por canal) ----------
export interface TelegramStatus {
  configured: boolean;
  connected: boolean;
  botUsername?: string;
  channelTitle?: string;
  channelUsername?: string;
  subscribers?: number;
  canPost?: boolean;
  inviteUrl: string | null;
  problem?: string;
}

export interface TelegramPost {
  id: string;
  text: string;
  hasImage: boolean;
  buttonText: string | null;
  buttonUrl: string | null;
  status: 'scheduled' | 'sending' | 'sent' | 'failed' | 'cancelled';
  scheduledAt: string;
  sentAt: string | null;
  error: string | null;
  link: string | null;
  createdAt: string;
}

export const getTelegramStatus = async (): Promise<TelegramStatus> => {
  const response = await adminApi.get('/telegram/status');
  return response.data;
};

export const getTelegramPosts = async (): Promise<TelegramPost[]> => {
  const response = await adminApi.get('/telegram/posts');
  return response.data.posts;
};

export const createTelegramPost = async (data: {
  text: string;
  image?: File | null;
  buttonText?: string;
  buttonUrl?: string;
  scheduledAt?: string | null;
}): Promise<TelegramPost> => {
  const fd = new FormData();
  fd.append('text', data.text);
  if (data.image) fd.append('image', data.image);
  if (data.buttonText) fd.append('buttonText', data.buttonText);
  if (data.buttonUrl) fd.append('buttonUrl', data.buttonUrl);
  if (data.scheduledAt) fd.append('scheduledAt', data.scheduledAt);
  const response = await adminApi.post('/telegram/posts', fd);
  return response.data.post;
};

export const cancelTelegramPost = async (id: string) => {
  const response = await adminApi.post(`/telegram/posts/${id}/cancel`);
  return response.data;
};

export const retryTelegramPost = async (id: string): Promise<TelegramPost> => {
  const response = await adminApi.post(`/telegram/posts/${id}/retry`);
  return response.data.post;
};

// ---------- Cruising (moderación) ----------
export interface CruisingReport {
  id: string
  nickname: string | null
  description: string | null
  reason: string
  status: 'pending' | 'resolved' | 'dismissed'
  createdAt: string
  totalReports: number
  banned: boolean
}

export interface CruisingOverview {
  online: number
  parties: number
  sessionsLast24h: number
  bans: number
  reports: CruisingReport[]
}

export const getCruisingOverview = async (): Promise<CruisingOverview> => (await adminApi.get('/cruising')).data
export const banCruisingReport = async (id: string) => (await adminApi.post(`/cruising/reports/${id}/ban`)).data
export const unbanCruisingReport = async (id: string) => (await adminApi.post(`/cruising/reports/${id}/unban`)).data
export const dismissCruisingReport = async (id: string) => (await adminApi.post(`/cruising/reports/${id}/dismiss`)).data
