// Offline TNoodle scramble generator (official WCA 3x3 random-state scrambler).
//
// Runs the bundled TNoodle jar inside a tiny persistent Java worker process
// (runtime/bin/java.exe from a jlink image + ScrambleWorker.class). The worker
// starts on the first request and stays warm, so the first scramble pays a
// one-time JVM start-up and later ones take roughly 0.2 s each. Nothing here
// touches the network.

'use strict';

const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const JAR_NAME = 'TNoodle-WCA-1.3.0.jar';
const REQUEST_TIMEOUT_MS = 20000;

class TnoodleScrambler {
  constructor(dir) {
    this.dir = dir;
    this.proc = null;
    this.ready = false;
    this.stdoutBuf = '';
    this.stderrTail = '';
    this.pending = new Map();
    this.nextId = 1;
  }

  _spawn() {
    const java = path.join(this.dir, 'runtime', 'bin', 'java.exe');
    const jar = path.join(this.dir, JAR_NAME);
    if (!fs.existsSync(java)) throw new Error(`TNoodle runtime is missing (${java}).`);
    if (!fs.existsSync(jar)) throw new Error(`TNoodle jar is missing (${jar}).`);

    const classpath = `${jar}${path.delimiter}${this.dir}`;
    const proc = spawn(java, ['-cp', classpath, 'ScrambleWorker'], {
      cwd: this.dir,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    this.proc = proc;
    this.ready = false;
    this.stdoutBuf = '';
    this.stderrTail = '';

    proc.stdout.setEncoding('utf8');
    proc.stderr.setEncoding('utf8');
    proc.stdout.on('data', (chunk) => this._onStdout(chunk));
    proc.stderr.on('data', (chunk) => {
      this.stderrTail = (this.stderrTail + chunk).slice(-2000);
    });
    // A broken pipe while the worker is dying must not throw in main.
    proc.stdin.on('error', () => {});
    proc.on('error', (err) => {
      if (this.proc === proc) this.proc = null;
      this.ready = false;
      this._failAll(new Error(`TNoodle could not start: ${err.message}`));
    });
    proc.on('exit', (code) => {
      if (this.proc !== proc) return;
      this.proc = null;
      this.ready = false;
      const detail = this.stderrTail.trim().split(/\r?\n/).filter(Boolean).pop();
      const suffix = code !== null ? ` (exit ${code})` : '';
      this._failAll(new Error(`TNoodle stopped unexpectedly${suffix}${detail ? `: ${detail}` : ''}.`));
    });
  }

  _onStdout(chunk) {
    this.stdoutBuf += chunk;
    let nl;
    while ((nl = this.stdoutBuf.indexOf('\n')) >= 0) {
      const line = this.stdoutBuf.slice(0, nl).replace(/\r$/, '');
      this.stdoutBuf = this.stdoutBuf.slice(nl + 1);
      if (!line) continue;
      if (!this.ready && line.startsWith('READY')) {
        this.ready = true;
        continue;
      }
      const tab = line.indexOf('\t');
      if (tab < 0) continue;
      const id = Number(line.slice(0, tab));
      const body = line.slice(tab + 1);
      const waiter = this.pending.get(id);
      if (!waiter) continue;
      this.pending.delete(id);
      clearTimeout(waiter.timer);
      if (body.startsWith('ERROR ')) waiter.reject(new Error(`TNoodle failed: ${body.slice(6)}`));
      else waiter.resolve(body);
    }
  }

  /** Resolve with the next official WCA 3x3 scramble (e.g. "R U2 F' ..."). */
  next() {
    return new Promise((resolve, reject) => {
      let proc;
      try {
        if (!this.proc || this.proc.exitCode !== null) this._spawn();
        proc = this.proc;
      } catch (err) {
        reject(err);
        return;
      }
      const id = this.nextId++;
      const timer = setTimeout(() => {
        if (!this.pending.has(id)) return;
        this.pending.delete(id);
        reject(new Error('TNoodle took too long to generate a scramble.'));
        // A stuck worker is discarded; the next request starts a fresh one.
        this._kill();
      }, REQUEST_TIMEOUT_MS);
      this.pending.set(id, { resolve, reject, timer });
      try {
        proc.stdin.write(`${id}\n`);
      } catch (err) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(new Error(`TNoodle worker could not be reached: ${err.message}`));
      }
    });
  }

  _failAll(err) {
    for (const waiter of this.pending.values()) {
      clearTimeout(waiter.timer);
      waiter.reject(err);
    }
    this.pending.clear();
  }

  _kill() {
    const proc = this.proc;
    this.proc = null;
    this.ready = false;
    if (!proc) return;
    try {
      proc.stdin.write('quit\n');
      proc.stdin.end();
    } catch {
      // Process is already gone.
    }
    const timer = setTimeout(() => {
      try {
        proc.kill();
      } catch {
        // Already exited.
      }
    }, 800);
    if (timer.unref) timer.unref();
  }

  dispose() {
    this._kill();
    this._failAll(new Error('TNoodle stopped.'));
  }

  // Stop the worker right away. Velopack swaps the app folder as soon as this
  // process exits, so a lingering java.exe must not keep files open.
  terminate() {
    const proc = this.proc;
    this.proc = null;
    this.ready = false;
    if (proc) {
      try {
        proc.stdin.write('quit\n');
        proc.stdin.end();
      } catch {
        // Process is already gone.
      }
      try {
        proc.kill();
      } catch {
        // Already exited.
      }
    }
    this._failAll(new Error('TNoodle stopped.'));
  }
}

module.exports = { TnoodleScrambler };
