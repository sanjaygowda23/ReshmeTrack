import { Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { startApp } from './pwa';
import { reveal } from './reveal';
import './style.css';

// Staff pages are a separate download that farmers never fetch.
const AdminApp = lazy(() => import('./admin/AdminApp'));
const staff = location.pathname.replace(import.meta.env.BASE_URL, '/').match(/^\/admin\/?$/);

if (staff) document.head.append(Object.assign(document.createElement('meta'), { name: 'robots', content: 'noindex' }));
reveal();
startApp();
const Staff = import.meta.env.VITE_DEMO === '1' ? lazy(() => import('./admin/DemoStaff')) : AdminApp;
createRoot(document.getElementById('root')).render(staff ? <Suspense><Staff /></Suspense> : <App />);
