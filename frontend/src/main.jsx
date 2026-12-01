import { Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { startApp } from './pwa';
import { reveal } from './reveal';
import './style.css';

// Staff pages are a separate download that farmers never fetch.
const AdminApp = lazy(() => import('./admin/AdminApp'));
const staff = /^\/admin\/?$/.test(location.pathname);

if (staff) document.head.append(Object.assign(document.createElement('meta'), { name: 'robots', content: 'noindex' }));
reveal();
startApp();
createRoot(document.getElementById('root')).render(staff ? <Suspense><AdminApp /></Suspense> : <App />);
