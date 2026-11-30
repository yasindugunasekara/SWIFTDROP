import dotenv from 'dotenv';
import http from 'node:http';
dotenv.config();

import { closeRabbitMQ } from '../config/rabbitmq.js';
import { createWorkerShutdown } from '../lifecycle/worker-shutdown.js';
import {
  startNotificationConsumer,
  stopNotificationConsumer,
  isNotificationConsumerRunning,
} from './notification-consumer.js';
import { startWebhookWorker, stopWebhookWorker, isWebhookWorkerRunning } from './webhook-worker.js';
import { db } from '../config/database.js';
import { withShutdownTimeout } from '../lifecycle/shutdown.js';
import { startEventOutbox, stopEventOutbox } from './event-outbox.js';

console.log('⚡ SwiftDrop Background Workers starting...');

let shuttingDown = false;
let startupFailed = false;
const healthServer = http.createServer(async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  if (req.url === '/health') {
    res.writeHead(shuttingDown || startupFailed ? 503 : 200).end(JSON.stringify({ status: 'alive' }));
    return;
  }
  if (req.url !== '/ready') { res.writeHead(404).end('{}'); return; }
  try {
    if (shuttingDown || !isNotificationConsumerRunning() || !isWebhookWorkerRunning()) throw new Error('Consumers unavailable');
    await withShutdownTimeout(db.query('SELECT 1'), 2000, 'Worker database readiness');
    res.writeHead(200).end(JSON.stringify({ status: 'ready' }));
  } catch { res.writeHead(503).end(JSON.stringify({ status: 'not_ready' })); }
});
healthServer.listen(Number(process.env.WORKER_HEALTH_PORT || 5001), '0.0.0.0');

const shutdown = createWorkerShutdown({
  stopConsumer: stopNotificationConsumer,
  stopWebhook: async () => { await stopWebhookWorker(); await stopEventOutbox(); },
  closeBroker: closeRabbitMQ,
  exit: code => { healthServer.close(); process.exit(startupFailed ? 1 : code); },
});

const handleShutdownSignal = (signal: string) => {
  shuttingDown = true;
  void shutdown(signal);
};

process.on('SIGINT', () => handleShutdownSignal('SIGINT'));
process.on('SIGTERM', () => handleShutdownSignal('SIGTERM'));

const init = async () => {
  try {
    if (shuttingDown) return;

    await startNotificationConsumer();
    if (shuttingDown) return;

    await startWebhookWorker();
    if (!shuttingDown) startEventOutbox();

    if (shuttingDown) {
      // A signal arrived while the webhook worker was starting. The shutdown
      // controller already ran, so stop any retry engine this late start added.
      await stopWebhookWorker();
      return;
    }

    console.log('✅ SwiftDrop Background Workers operational.');
  } catch (error) {
    console.error('Worker startup failure:', error);
    startupFailed = true;
    // Do not leave an apparently healthy pod with no consumers running.
    await shutdown('startup-failure');
    process.exitCode = 1;
  }
};

void init();
