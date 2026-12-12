import { readEnvironment } from './config/environment.js';
import { openDatabase } from './config/database.js';
import { createApp } from './app.js';
import { MonitoringJob } from './jobs/monitoring.job.js';
const config = readEnvironment();
const database = openDatabase(config.databasePath);
const { app, repository, monitor } = createApp(database, {
  maxEndpoints: config.maxEndpoints,
  enableDemo: config.enableDemo,
  serveClient: true,
});
const job = new MonitoringJob(repository, monitor, config.concurrency);
const server = app.listen(config.port, config.host, () => {
  console.log(`API Status Monitor: http://${config.host}:${config.port}`);
  job.start();
});
server.on('error', (error) => {
  console.error('Server could not start:', error.message);
  job.stop();
  database.close();
  process.exitCode = 1;
});
let closing = false;
async function shutdown(): Promise<void> {
  if (closing) return;
  closing = true;
  console.log('Stopping monitoring…');
  job.stop();
  server.close();
  await monitor.stop();
  server.closeAllConnections();
  database.close();
}
process.on('SIGINT', () => {
  void shutdown();
});
process.on('SIGTERM', () => {
  void shutdown();
});
