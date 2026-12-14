import { createApp } from './app.js';

const port = Number.parseInt(process.env.PORT ?? '3000', 10) || 3000;
const app = createApp();

const server = app.listen(port, () => {
  console.log(`PASTEvault listening on http://localhost:${port}`);
});

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`Received ${signal}, shutting down.`);
  server.close(() => {
    app.locals.closeDb();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 5000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
