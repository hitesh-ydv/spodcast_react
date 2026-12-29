import axios from "axios";
import { decodeObject } from "../utils/decodeHtml";

const API_URL = import.meta.env.VITE_API_URL;

const api = axios.create({
  baseURL: API_URL,
  timeout: 15000,
});

let refreshPromise = null;

const getNewToken = async () => {
  if (!refreshPromise) {
    refreshPromise = axios
      .get(`${API_URL}/api/session`, { timeout: 10000 })
      .then(({ data }) => {
        sessionStorage.setItem("token", data.token);
        return data.token;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
};

api.interceptors.request.use(async (config) => {
  let token = sessionStorage.getItem("token");

  if (!token) {
    token = await getNewToken();
  }

  config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (response) => {
    response.data = decodeObject(response.data);
    return response;
  },
  async (error) => {
    const originalRequest = error.config;

    if (
      originalRequest &&
      error.response?.status === 401 &&
      !originalRequest._retry
    ) {
      originalRequest._retry = true;

      try {
        const token = await getNewToken();
        originalRequest.headers.Authorization = `Bearer ${token}`;
        return api(originalRequest);
      } catch (err) {
        sessionStorage.removeItem("token");
        return Promise.reject(err);
      }
    }

    return Promise.reject(error);
  }
);

export default api;
