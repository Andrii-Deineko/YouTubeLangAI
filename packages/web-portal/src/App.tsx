import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { PortalProvider } from './context/PortalContext';
import { PortalLayout } from './components/PortalLayout';
import { LoginPage } from './pages/LoginPage';
import { WordsListPage } from './pages/WordsListPage';
import { WordDetailPage } from './pages/WordDetailPage';
import { HistoryPage } from './pages/HistoryPage';
import { SettingsPage } from './pages/SettingsPage';
import { AdminPage } from './pages/AdminPage';

export function App() {
  return (
    <PortalProvider>
      <BrowserRouter>
        <PortalLayout>
          <Routes>
            <Route path="/" element={<WordsListPage />} />
            <Route path="/words" element={<WordsListPage />} />
            <Route path="/words/:cardId" element={<WordDetailPage />} />
            <Route path="/lexicon/:lang/:lemma" element={<WordDetailPage />} />
            <Route path="/history" element={<HistoryPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/admin" element={<AdminPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="*" element={<Navigate to="/words" replace />} />
          </Routes>
        </PortalLayout>
      </BrowserRouter>
    </PortalProvider>
  );
}
