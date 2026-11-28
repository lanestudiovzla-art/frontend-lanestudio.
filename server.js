const express = require('express');
const path = require('path');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

app.get('/firebase-config.js', (_req, res) => {
  res.type('application/javascript');
  if (process.env.FIREBASE_API_KEY) {
    const config = {
      apiKey: process.env.FIREBASE_API_KEY,
      authDomain: process.env.FIREBASE_AUTH_DOMAIN || '',
      projectId: process.env.FIREBASE_PROJECT_ID || '',
      storageBucket: process.env.FIREBASE_STORAGE_BUCKET || '',
      messagingSenderId: process.env.FIREBASE_MESSAGING_SENDER_ID || '',
      appId: process.env.FIREBASE_APP_ID || ''
    };
    res.send(`window.__FIREBASE_CONFIG__ = ${JSON.stringify(config)};`);
    return;
  }
  res.send('window.__FIREBASE_CONFIG__ = null;');
});

app.use((req, res, next) => {
  const reqPath = req.path.toLowerCase();
  if (
    reqPath.startsWith('/.') ||
    reqPath.startsWith('/node_modules') ||
    reqPath === '/server.js' ||
    reqPath === '/package.json' ||
    reqPath === '/package-lock.json' ||
    reqPath === '/metadata.json'
  ) {
    return res.status(404).send('Not found');
  }
  next();
});

app.use(express.static(__dirname));

app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, HOST, () => {
  console.log(`LAN Estudio server listening on http://${HOST}:${PORT}`);
});
