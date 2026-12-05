import './workflow.css';
import { IconBell, IconChart, IconClipboard, IconFile, IconRepeat, IconUsers } from './components/Icons.jsx';
import { IconBoard, IconHome } from './components/WorkflowIcons.jsx';
import BoardPage from './pages/BoardPage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import MembersPage from './pages/MembersPage.jsx';
import NotificationsPage from './pages/NotificationsPage.jsx';
import ProfilePage from './pages/ProfilePage.jsx';
import ProjectsPage from './pages/ProjectsPage.jsx';
import RecurringRulesPage from './pages/RecurringRulesPage.jsx';
import ReportsPage from './pages/ReportsPage.jsx';
import TaskDetailsPage from './pages/TaskDetailsPage.jsx';

/**
 * Every page of the app, in one list. To add a page: create it in pages/, then add one line here.
 * It gets its own URL, a sidebar link (unless hidden: true) and a browser-tab title.
 * Each page receives { userId, onChange } and may use nested routes below its path.
 */
export const PAGES = [
  { path: '/dashboard', label: 'Dashboard', Icon: IconHome, Component: DashboardPage }, // Member C
  { path: '/projects', label: 'Projects & Tasks', Icon: IconClipboard, Component: ProjectsPage }, // Member B
  { path: '/recurring', label: 'Recurring', Icon: IconRepeat, Component: RecurringRulesPage }, // Member A
  { path: '/tasks', label: 'Task Details', Icon: IconFile, Component: TaskDetailsPage }, // Members C and D
  { path: '/reports', label: 'Reports', Icon: IconChart, Component: ReportsPage }, // Member C
  { path: '/board', label: 'Task Board', Icon: IconBoard, Component: BoardPage }, // Member C
  { path: '/members', label: 'Members & Roles', Icon: IconUsers, Component: MembersPage }, // Member D (US18)
  { path: '/notifications', label: 'Notifications', Icon: IconBell, Component: NotificationsPage }, // Member E
  { path: '/profile', label: 'Profile', Component: ProfilePage, hidden: true }, // Member E (opened from the account block)
];
