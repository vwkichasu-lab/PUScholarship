import fs from 'fs';
try {
  fs.copyFileSync('dist/index.html', 'dist/404.html');
  console.log('404.html created for SPA fallback');
} catch (e) {
  console.warn('Could not create 404.html:', e.message);
}
