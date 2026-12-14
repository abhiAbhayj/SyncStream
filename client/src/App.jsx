import React, { Suspense, lazy, useEffect, useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { SocketProvider } from './context/SocketContext';
import { MusicProvider, useMusic } from './context/MusicContext';
import Navbar from './components/Navbar';
import BottomNav from './components/BottomNav';
import Footer from './components/Footer';
import ScrollRestoration from './components/ScrollRestoration';
import ServerWakeup from './components/ServerWakeup';
import LogoutConfirmModal from './components/LogoutConfirmModal';
import SpotlightSearchModal from './components/SpotlightSearchModal';
import ErrorBoundary from './components/ErrorBoundary';

// Keep landing page eager for instant initial paint; code-split all secondary routes & heavy modals
import Home from './pages/Home';
const Search = lazy(() => import('./pages/Search'));
const Music = lazy(() => import('./pages/Music'));
const MediaDetail = lazy(() => import('./pages/MediaDetail'));
const WatchParty = lazy(() => import('./pages/WatchParty'));
const Watchlist = lazy(() => import('./pages/Watchlist'));
const Profile = lazy(() => import('./pages/Profile'));
const Login = lazy(() => import('./pages/Login'));
const Register = lazy(() => import('./pages/Register'));
const Catalog = lazy(() => import('./pages/Catalog'));
const PersonDetail = lazy(() => import('./pages/PersonDetail'));
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'));

const VoiceAssistant = lazy(() => import('./components/VoiceAssistant'));
const MusicPlayerBar = lazy(() => import('./components/MusicPlayerBar'));
const MusicModal = lazy(() => import('./components/MusicModal'));
const AddToPlaylistModal = lazy(() => import('./components/AddToPlaylistModal'));

const RouteFallback = () => (
  <div className="min-h-[60vh] flex items-center justify-center px-4">
    <div
      className="w-8 h-8 rounded-full border-2 border-[var(--accent)] border-t-transparent animate-spin"
      aria-label="Loading page"
    />
  </div>
);

// Protected Route Wrapper
const ProtectedRoute = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) return <RouteFallback />;
  if (!user) return <Navigate to="/login" replace />;
  return children;
};

function AppContent() {
  const { currentTrack, songForPlaylistModal, closeAddToPlaylist } = useMusic();
  const [showVoiceAssistant, setShowVoiceAssistant] = useState(false);

  useEffect(() => {
    let idleId;
    let timerId;
    const mountDeferred = () => setShowVoiceAssistant(true);
    if (typeof window.requestIdleCallback === 'function') {
      idleId = window.requestIdleCallback(mountDeferred, { timeout: 1500 });
    } else {
      timerId = window.setTimeout(mountDeferred, 1200);
    }
    return () => {
      if (idleId && typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(idleId);
      }
      if (timerId) {
        window.clearTimeout(timerId);
      }
    };
  }, []);

  React.useEffect(() => {
    const ALL_THEMES = [
      'theme-cinema-slate',
      'theme-midnight-velvet',
      'theme-nordic-monolith',
      'theme-emerald-noir',
      'theme-royal-amethyst',
      'theme-amber-solstice',
      // Legacy classes
      'theme-cryo-glacial',
      'theme-magma-thermal',
      'theme-emerald-biogrid',
      'theme-cobalt-quantum',
      'theme-golden-sunfire',
      'theme-obsidian-void',
      'theme-cyberpunk-synthwave',
      'theme-mystic-amethyst',
      'theme-storm-thunder',
      'theme-synthwave',
      'theme-cryo-vault',
      'theme-solar-flare',
      'theme-cosmic-singularity',
      'theme-plasma-web',
      'theme-cyber-foundry',
      'theme-bioluminescent-trench',
      'theme-windy-sakura',
      'theme-yokohama-night'
    ];
    const validThemes = [
      'cinema-slate',
      'midnight-velvet',
      'nordic-monolith',
      'emerald-noir',
      'royal-amethyst',
      'amber-solstice'
    ];
    let savedTheme = localStorage.getItem('syncstream_theme') || 'cinema-slate';
    const legacyMap = {
      'cryo-glacial': 'cinema-slate',
      'cryo-vault': 'cinema-slate',
      'obsidian-void': 'nordic-monolith',
      'magma-thermal': 'midnight-velvet',
      'solar-flare': 'midnight-velvet',
      'emerald-biogrid': 'emerald-noir',
      'plasma-web': 'emerald-noir',
      'cobalt-quantum': 'royal-amethyst',
      'storm-thunder': 'royal-amethyst',
      'mystic-amethyst': 'royal-amethyst',
      'golden-sunfire': 'cinema-slate',
      'cyberpunk-synthwave': 'royal-amethyst',
      synthwave: 'royal-amethyst',
      aurora: 'cinema-slate',
      'neon-frost': 'nordic-monolith',
      'abyssal-trench': 'royal-amethyst',
      'nebula-drift': 'royal-amethyst',
      'citrus-arcade': 'cinema-slate'
    };
    if (legacyMap[savedTheme]) {
      savedTheme = legacyMap[savedTheme];
      localStorage.setItem('syncstream_theme', savedTheme);
    } else if (!validThemes.includes(savedTheme)) {
      savedTheme = 'cinema-slate';
      localStorage.setItem('syncstream_theme', 'cinema-slate');
    }
    ALL_THEMES.forEach(cls => document.body.classList.remove(cls));
    document.body.classList.add(`theme-${savedTheme}`);
  }, []);

  return (
    <div className="flex flex-col min-h-screen relative overflow-x-clip w-full max-w-full">
      <ScrollRestoration />
      <Navbar />
      <main className="flex-grow transition-all duration-300">
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/search" element={<Search />} />
            <Route path="/music" element={<Music />} />
            <Route path="/media/:type/:id" element={<MediaDetail />} />
            <Route path="/person/:source/:id" element={<PersonDetail />} />
            <Route path="/catalog/:category/:type" element={<Catalog />} />
            
            {/* Protected Routes */}
            <Route 
              path="/room/:code" 
              element={
                <ProtectedRoute>
                  <WatchParty />
                </ProtectedRoute>
              } 
            />
            <Route 
              path="/watchlist" 
              element={
                <ProtectedRoute>
                  <Watchlist />
                </ProtectedRoute>
              } 
            />
            <Route 
              path="/profile" 
              element={
                <ProtectedRoute>
                  <Profile />
                </ProtectedRoute>
              } 
            />

            {/* Auth Routes */}
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            
            {/* Fallback */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </main>
      <Footer />
      <BottomNav />
      {Boolean(currentTrack) && (
        <Suspense fallback={null}>
          <MusicPlayerBar />
          <MusicModal />
        </Suspense>
      )}
      {Boolean(songForPlaylistModal) && (
        <Suspense fallback={null}>
          <AddToPlaylistModal
            song={songForPlaylistModal}
            isOpen={true}
            onClose={closeAddToPlaylist}
          />
        </Suspense>
      )}
      {showVoiceAssistant && (
        <Suspense fallback={null}>
          <VoiceAssistant />
        </Suspense>
      )}
      <ServerWakeup />
      <LogoutConfirmModal />
      <SpotlightSearchModal />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <Router>
        <AuthProvider>
          <SocketProvider>
            <MusicProvider>
              <AppContent />
            </MusicProvider>
          </SocketProvider>
        </AuthProvider>
      </Router>
    </ErrorBoundary>
  );
}
