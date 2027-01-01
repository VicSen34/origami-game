import './ui/style.css';
import { startApp } from './app';
import { t } from './i18n';

document.title = t('app.title');

try {
  startApp();
} catch (err) {
  console.error(err);
  const pre = document.createElement('pre');
  pre.className = 'fatal';
  pre.textContent = t('app.startFailed', { error: String(err) });
  document.body.append(pre);
}
