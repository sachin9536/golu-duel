import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/lilita-one/latin-400.css';
import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/latin-800.css';
import '@fontsource/nunito/latin-900.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/components.css';
import './styles/ui-kit.css';
import './styles/scenes.css';
import './styles/screens-polish.css';
// Imported after the shared styles so battle.css (pulled in by App) wins on equal specificity.
import { App } from './app/App';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
