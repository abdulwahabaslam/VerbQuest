import { Link, Route, Routes } from 'react-router-dom';
import DashboardPage from '../features/dashboard/DashboardPage';
import GamePage from '../features/games/GamePage';
import LearningPathPage from '../features/learning-path/LearningPathPage';
import TopicPage from '../features/learning-path/TopicPage';
import SettingsPage from '../features/settings/SettingsPage';
import VerbDetailPage from '../features/verb-detail/VerbDetailPage';
import VerbExplorerPage from '../features/verb-explorer/VerbExplorerPage';
import { Layout } from './Layout';
import { ProgressProvider, ServicesProvider, type AppServices } from './providers';

function NotFound() {
  return (
    <div>
      <h1 className="text-3xl font-semibold">Page not found</h1>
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
      <ProgressProvider>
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
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </ProgressProvider>
    </ServicesProvider>
  );
}
