import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';

// Run only against this isolated child: never consume the configured real queues.
const worker=spawn(process.execPath,['dist/workers/index.js'],{
  cwd:fileURLToPath(new URL('../server/',import.meta.url)),
  env:{...process.env,WORKER_HEALTH_PORT:'15001',RABBITMQ_URL:'amqp://127.0.0.1:1',DATABASE_URL:'postgresql://test:test@127.0.0.1:1/swiftdrop_test',DATABASE_DRIVER:'postgres'},
  stdio:['ignore','pipe','pipe'],
});
let output=''; worker.stdout.on('data',c=>output+=c);worker.stderr.on('data',c=>output+=c);
try {
  let healthy=false;
  for(let i=0;i<40;i++) {
    if(worker.exitCode!==null)throw new Error('Isolated worker exited before health was available');
    try {const r=await fetch('http://127.0.0.1:15001/health',{signal:AbortSignal.timeout(250)}); if(r.status===200){healthy=true;break;}}catch{}
    await delay(100);
  }
  assert(healthy,'Worker health endpoint must start even when RabbitMQ is unavailable');
  const ready=await fetch('http://127.0.0.1:15001/ready',{signal:AbortSignal.timeout(3000)});
  assert.equal(ready.status,503);
  assert.deepEqual(await ready.json(),{status:'not_ready'});
  console.log('PASS: isolated worker stays alive with unavailable dependencies and reports not ready.');
} finally {
  if (worker.exitCode === null && worker.signalCode === null) {
    const exited=once(worker,'exit');worker.kill();await exited;
  }
}
