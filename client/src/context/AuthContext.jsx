import React, { createContext, useContext, useState, useEffect } from 'react';
import axios from 'axios';
import { syncLocalContinueWatchingToServer, fetchContinueWatching, clearContinueWatchingClientState } from '../utils/continueWatching';

const AuthContext = createContext();

export const useAuth = () => useContext(AuthContext);

const CACHED_USER_KEY = 'syncstream_cached_user_v1';

const readCachedUser = () => {
  try {
    const storedToken = localStorage.getItem('token');
    if (!storedToken) return null;
    const raw = localStorage.getItem(CACHED_USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

const writeCachedUser = (userData) => {
  try {
    if (userData) {
      localStorage.setItem(CACHED_USER_KEY, JSON.stringify(userData));
    } else {
      localStorage.removeItem(CACHED_USER_KEY);
    }
  } catch {
    // Ignore storage access failures
  }
};

export const AuthProvider = ({ children }) => {
  const [token, setToken] = useState(() => {
    try {
      return localStorage.getItem('token');
    } catch {
      return null;
    }
  });
  const [user, setUser] = useState(() => readCachedUser());
  const [loading, setLoading] = useState(() => {
    try {
      return Boolean(localStorage.getItem('token') && !readCachedUser());
    } catch {
      return false;
    }
  });

  // Configure global axios default authorization header
  if (token) {
    axios.defaults.headers.common['Authorization'] = `Bearer ${token}`;
  } else {
    delete axios.defaults.headers.common['Authorization'];
  }

  useEffect(() => {
    const fetchUser = async () => {
      if (!token) {
        setLoading(false);
        return;
      }
      try {
        const res = await axios.get('/api/auth/profile', { timeout: 12000 });
        setUser(res.data.user);
        writeCachedUser(res.data.user);
        // Load Continue Watching from MySQL
        fetchContinueWatching().catch(() => {});
      } catch (err) {
        const status = err.response?.status;
        if (status === 401 || status === 403) {
          console.error('Session expired or unauthorized:', err.message);
          logout();
        } else {
          // Preserve cached session across cold-starts, offline periods, and timeouts
          console.warn('Deferred profile sync (server waking or offline):', err.message);
        }
      } finally {
        setLoading(false);
      }
    };

    fetchUser();
  }, [token]);

  const login = async (phone_number, password) => {
    try {
      const res = await axios.post('/api/auth/login', { phone_number, password });
      const { token: userToken, user: userData } = res.data;
      localStorage.setItem('token', userToken);
      writeCachedUser(userData);
      setToken(userToken);
      setUser(userData);
      // Sync guest continue watching items into user's MySQL account
      syncLocalContinueWatchingToServer().catch(() => {});
      return { success: true };
    } catch (err) {
      const status = err.response?.status;
      return {
        success: false,
        error: err.response?.data?.error || (status === 500 ? 'Server error. Database is offline or unreachable.' : 'Login failed. Please check your credentials.')
      };
    }
  };

  const register = async (username, phone_number, password) => {
    try {
      const res = await axios.post('/api/auth/register', { username, phone_number, password });
      const { token: userToken, user: userData } = res.data;
      localStorage.setItem('token', userToken);
      writeCachedUser(userData);
      setToken(userToken);
      setUser(userData);
      // Sync guest continue watching items into user's MySQL account
      syncLocalContinueWatchingToServer().catch(() => {});
      return { success: true };
    } catch (err) {
      const status = err.response?.status;
      return {
        success: false,
        error: err.response?.data?.error || (status === 500 ? 'Server error. Database is offline or unreachable.' : 'Registration failed. Try a different username/phone number.')
      };
    }
  };

  const logout = () => {
    localStorage.removeItem('token');
    writeCachedUser(null);
    clearContinueWatchingClientState();
    setToken(null);
    setUser(null);
  };

  const updateProfile = async (username, avatarUrl) => {
    try {
      const res = await axios.put('/api/auth/profile', { username, avatar_url: avatarUrl });
      const { token: newToken, user: updatedUser } = res.data;
      localStorage.setItem('token', newToken);
      writeCachedUser(updatedUser);
      setToken(newToken);
      setUser(updatedUser);
      return { success: true };
    } catch (err) {
      return {
        success: false,
        error: err.response?.data?.error || 'Failed to update profile.'
      };
    }
  };

  const value = {
    user,
    token,
    loading,
    login,
    register,
    logout,
    updateProfile
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
