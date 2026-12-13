import './mock';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../app/styles.css';
import App from '../app/App';

const container = document.getElementById('root');
if (!container) throw new Error('找不到 #root 容器');

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// ?autoscan 会在加载后自动点「开始检测」，方便截图和冒烟测试
if (new URLSearchParams(window.location.search).has('autoscan')) {
  const timer = window.setInterval(() => {
    const button = [...document.querySelectorAll('button')].find((item) =>
      item.textContent?.includes('开始检测'),
    );
    if (button) {
      button.click();
      window.clearInterval(timer);
    }
  }, 80);
  window.setTimeout(() => window.clearInterval(timer), 8000);
}
