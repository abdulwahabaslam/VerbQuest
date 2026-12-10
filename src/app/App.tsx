import { Link, Route, Routes } from 'react-router-dom';
import NewPasswordPage from '../features/account/NewPasswordPage';
import ResetPasswordPage from '../features/account/ResetPasswordPage';
import SignInPage from '../features/account/SignInPage';
import SignUpPage from '../features/account/SignUpPage';
import DashboardPage from '../features/dashboard/DashboardPage';
import GamePage from '../features/games/GamePage';
import LearningPathPage from '../features/learning-path/LearningPathPage';
import TopicPage from '../features/learning-path/TopicPage';
import PrivacyPage from '../features/privacy/PrivacyPage';
import SettingsPage from '../features/settings/SettingsPage';
import VerbDetailPage from '../features/verb-detail/VerbDetailPage';
import VerbExplorerPage from '../features/verb-explorer/VerbExplorerPage';
import { AuthProvider } from './auth';
import { Layout } from './Layout';
import { SyncBridge } from './sync';
import { ProgressProvider, ServicesProvider, type AppServices } from './providers';

function NotFound() {
  return (
    <div>
      <h1 className="text-3xl font-medium">Page not found</h1>
      <p className="mt-2 text-muted">There's nothing at this address.</p>
      <Link to="/" className="btn btn-primary mt-5">
        Go to the dashboard
      </Link>
    </div>
  );
}

export function App({ services }: { services: AppServices }) {
  return (
    <ServicesProvider services={services}>
      <AuthProvider service={services.auth}>
      <ProgressProvider>
        <SyncBridge />
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<DashboardPage />} />
            <Route path="path" element={<LearningPathPage />} />
            <Route path="path/:topicId" element={<TopicPage />} />
            <Route path="verbs" element={<VerbExplorerPage />} />
            <Route path="verbs/:verbId" element={<VerbDetailPage />} />
            <Route path="play" element={<GamePage />} />
            <Route path="play/:gameId" element={<GamePage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="privacy" element={<PrivacyPage />} />
            <Route path="account/sign-in" element={<SignInPage />} />
            <Route path="account/sign-up" element={<SignUpPage />} />
            <Route path="account/reset-password" element={<ResetPasswordPage />} />
            <Route path="account/new-password" element={<NewPasswordPage />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </ProgressProvider>
      </AuthProvider>
    </ServicesProvider>
  );
}
