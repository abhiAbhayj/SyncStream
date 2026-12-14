import React, { createContext, useContext, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from './AuthContext';

const SocketContext = createContext();

export const useSocket = () => useContext(SocketContext);

export const SocketProvider = ({ children }) => {
  const [socket, setSocket] = useState(null);
  const { token } = useAuth();
  const { pathname } = useLocation();
  const isRoomRoute = pathname.startsWith('/room/');

  useEffect(() => {
    if (!token || !isRoomRoute) {
      setSocket((prev) => {
        if (prev) prev.disconnect();
        return null;
      });
      return;
    }

    let cancelled = false;
    let activeSocket = null;

    const connectSocket = async () => {
      const { io } = await import('socket.io-client');
      if (cancelled) return;

      // Connect to Backend WebSocket server dynamically
      const isLocal = typeof window !== 'undefined' &&
        (window.location.hostname === 'localhost' ||
         window.location.hostname === '127.0.0.1' ||
         window.location.hostname.startsWith('192.168.'));

      // In local dev -> http://localhost:5000 (or LAN IP)
      // In production (Vercel / Netlify / Render) -> https://syncstream-api-0vns.onrender.com
      const socketUrl = import.meta.env.VITE_API_URL || (isLocal ? `${window.location.protocol}//${window.location.hostname}:5000` : 'https://syncstream-api-0vns.onrender.com');

      console.log('[Socket] Connecting to:', socketUrl);

      activeSocket = io(socketUrl, {
        transports: ['websocket', 'polling'],
        autoConnect: true,
        reconnection: true,
        reconnectionAttempts: 10,
        reconnectionDelay: 1000
      });

      setSocket(activeSocket);

      activeSocket.on('connect', () => {
        console.log('[Socket] Connected to server:', activeSocket.id);
      });

      activeSocket.on('connect_error', (error) => {
        console.error('[Socket] Connection error:', error.message);
      });
    };

    connectSocket();

    return () => {
      cancelled = true;
      if (activeSocket) {
        activeSocket.disconnect();
      }
      setSocket(null);
    };
  }, [token, isRoomRoute]);

  return (
    <SocketContext.Provider value={socket}>
      {children}
    </SocketContext.Provider>
  );
};
