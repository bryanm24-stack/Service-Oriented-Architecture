import axios from 'axios';

let memoryAccessToken = null;
let refreshPromise = null;

export const setMemoryAccessToken = (token) => {
  memoryAccessToken = typeof token === 'string' && token.length ? token : null;
};

export const getMemoryAccessToken = () => memoryAccessToken;

export const clearPrivateClientState = () => {
  memoryAccessToken = null;
};

const apiClient = axios.create({
  baseURL: '/api/v1',
  withCredentials: true,
  headers: { Accept: 'application/json' },
});

// One shared refresh promise prevents parallel 401 responses from rotating the
// same refresh cookie multiple times. 403 is deliberately never refreshed.
export const logoutClient = async () => {
  try {
    await apiClient.post('/auth/logout');
  } finally {
    clearPrivateClientState();
  }
};

const refreshAccessToken = () => {
  if (!refreshPromise) {
    refreshPromise = axios
      .post('/api/v1/auth/refresh', {}, { withCredentials: true, headers: { Accept: 'application/json' } })
      .then((response) => {
        const token = response.data?.accessToken;
        if (typeof token !== 'string' || !token) throw new Error('Refresh response tidak valid');
        setMemoryAccessToken(token);
        return token;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
};

apiClient.interceptors.request.use(
  (config) => {
    if (memoryAccessToken) {
      config.headers = config.headers || {};
      config.headers.Authorization = `Bearer ${memoryAccessToken}`;
    }
    return config;
  },
  (error) => Promise.reject(error),
);

apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    if (error.response?.status !== 401 || !originalRequest || originalRequest._retry) {
      return Promise.reject(error);
    }
    originalRequest._retry = true;
    try {
      const token = await refreshAccessToken();
      originalRequest.headers = originalRequest.headers || {};
      originalRequest.headers.Authorization = `Bearer ${token}`;
      return apiClient(originalRequest);
    } catch (refreshError) {
      clearPrivateClientState();
      if (typeof window !== 'undefined') window.location.assign('/login');
      return Promise.reject(refreshError);
    }
  },
);

export default apiClient;
