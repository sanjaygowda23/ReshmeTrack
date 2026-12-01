import { createRoot } from 'react-dom/client';
import App from './App';
import { reveal } from './reveal';
import './style.css';

reveal();
createRoot(document.getElementById('root')).render(<App />);
