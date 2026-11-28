// ml_model/mlPredictor.js
// Bridges Node.js Express API to a persistent Python scikit-learn worker (ml_model/predict_sklearn.py)

const { spawn } = require('child_process');
const path = require('path');

const SCRIPT_PATH = path.join(__dirname, 'predict_sklearn.py');
const PYTHON_CMD = process.env.PYTHON_PATH || 'python';

let worker = null;
let readyPromise = null;
let buffer = '';
let nextId = 1;
const pending = new Map();

function ensureWorker() {
  if (worker && !worker.killed && readyPromise) {
    return readyPromise;
  }

  readyPromise = new Promise((resolve, reject) => {
    const child = spawn(PYTHON_CMD, ['-u', SCRIPT_PATH], {
      cwd: path.join(__dirname, '..'),
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    worker = child;
    buffer = '';
    let settled = false;

    const timeout = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error('Timed out waiting for scikit-learn Python worker to start.'));
      }
    }, 15000);

    child.stdout.on('data', (chunk) => {
      buffer += chunk.toString();
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || '';

      for (const line of lines) {
        if (!line.trim()) continue;
        let msg;
        try {
          msg = JSON.parse(line);
        } catch {
          continue;
        }

        if (msg.status === 'ready') {
          if (!settled) {
            settled = true;
            clearTimeout(timeout);
            resolve();
          }
          continue;
        }

        if (msg.id !== undefined && pending.has(msg.id)) {
          const { resolve: resFn, reject: rejFn } = pending.get(msg.id);
          pending.delete(msg.id);
          if (msg.ok) resFn(msg.result);
          else rejFn(new Error(msg.error || 'scikit-learn prediction error'));
        }
      }
    });

    child.stderr.on('data', (errChunk) => {
      const text = errChunk.toString().trim();
      if (text) console.error('[sklearn-worker stderr]', text);
    });

    child.on('exit', (code) => {
      if (!settled) {
        settled = true;
        clearTimeout(timeout);
        reject(new Error(`scikit-learn worker exited early with code ${code}`));
      }
      for (const [, { rejFn }] of pending.entries()) {
        rejFn(new Error(`scikit-learn worker exited with code ${code}`));
      }
      pending.clear();
      worker = null;
      readyPromise = null;
    });
  });

  return readyPromise;
}

async function predictWithML(params) {
  await ensureWorker();
  const id = nextId++;

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      if (pending.has(id)) {
        pending.delete(id);
        reject(new Error('scikit-learn prediction timed out'));
      }
    }, 10000);

    pending.set(id, {
      resolve: (res) => {
        clearTimeout(timer);
        resolve(res);
      },
      reject: (err) => {
        clearTimeout(timer);
        reject(err);
      },
      rejFn: (err) => {
        clearTimeout(timer);
        reject(err);
      },
    });

    worker.stdin.write(JSON.stringify({ id, params }) + '\n');
  });
}

module.exports = { predictWithML, ensureWorker };
