"use strict";

// Connects the module-only Go/WASAPI mode (--sip-bridge) with a SipRtpSession.
// Go sends/receives "PCM <base64>" lines; RTP stays in Node.

const path = require("node:path");
const { spawn, execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { createInterface } = require("node:readline");

const execFileAsync = promisify(execFile);
const DEFAULT_VOICE_BRIDGE = path.join(__dirname, "..", "tools", "voice", "VoiceBridge.exe");
const PCM_FRAME_SAMPLES = 160;
const PCM_FRAME_BYTES = PCM_FRAME_SAMPLES * 2;

function encodePcmLine(samples) {
  const buffer = Buffer.alloc(PCM_FRAME_BYTES);
  for (let i = 0; i < PCM_FRAME_SAMPLES; i += 1) buffer.writeInt16LE((samples?.[i] || 0) | 0, i * 2);
  return "PCM " + buffer.toString("base64") + "\n";
}

function decodePcmLine(line) {
  if (typeof line !== "string" || !line.startsWith("PCM ")) return null;
  const buffer = Buffer.from(line.slice(4).trim(), "base64");
  if (buffer.length !== PCM_FRAME_BYTES) return null;
  const samples = new Int16Array(PCM_FRAME_SAMPLES);
  for (let i = 0; i < PCM_FRAME_SAMPLES; i += 1) samples[i] = buffer.readInt16LE(i * 2);
  return samples;
}

function moduleAudioSelection(probe) {
  const pattern = /(quectel|qdc507|baiwang|ac interface|as interface)/i;
  const input = (probe?.inputs || []).find((name) => pattern.test(name));
  const output = (probe?.outputs || []).find((name) => pattern.test(name));
  if (!input || !output) return null;
  return { ModemIn: input, ModemOut: output };
}

async function probeSipAudio(executable = DEFAULT_VOICE_BRIDGE) {
  const { stdout } = await execFileAsync(executable, ["--probe"], { windowsHide: true, timeout: 5000, maxBuffer: 65536 });
  return JSON.parse(String(stdout));
}

class SipAudioBridge {
  constructor({ selection, rtp, executable = DEFAULT_VOICE_BRIDGE, spawnProcess = spawn, logger = null, timeoutMs = 5000 } = {}) {
    if (!selection || !selection.ModemIn || !selection.ModemOut) throw new TypeError("a ModemIn/ModemOut device selection is required");
    if (!rtp || typeof rtp.sendPcm !== "function") throw new TypeError("an RTP session is required");
    this.selection = { ModemIn: selection.ModemIn, ModemOut: selection.ModemOut };
    this.rtp = rtp;
    this.executable = executable;
    this.spawnProcess = spawnProcess;
    this.logger = logger;
    this.timeoutMs = timeoutMs;
    this.child = null;
    this.lines = null;
    this.ready = false;
    this.stopping = false;
    this.previousOnPcm = null;
    this.onPcmForward = samples => {
      if (this._sendToChild(samples)) this.noteFrame(this.frames.fromPhone);
    };
    this.frames = null;
  }

  get running() { return Boolean(this.child && this.ready); }

  noteFrame(direction) {
    const elapsed = Math.round(performance.now() - this.frames.start);
    direction.count++;
    direction.firstMs ??= elapsed;
    direction.lastMs = elapsed;
  }

  diagnostics() {
    if (!this.frames) return null;
    const elapsed = Math.round(performance.now() - this.frames.start);
    const summary = ({ count, firstMs, lastMs }) => ({
      count, firstMs: firstMs ?? null, recent: count > 0 && elapsed - lastMs < 5000,
    });
    return {
      elapsedMs: elapsed, fromPhone: summary(this.frames.fromPhone),
      fromModule: summary(this.frames.fromModule),
    };
  }

  start() {
    if (this.child) return Promise.resolve(this.ready);
    this.stopping = false;
    this.frames = { start: performance.now(), fromPhone: { count: 0 }, fromModule: { count: 0 } };
    const child = this.spawnProcess(this.executable, ["--sip-bridge"], { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
    this.child = child;
    this.ready = false;
    this.lines = createInterface({ input: child.stdout });
    return new Promise((resolve, reject) => {
      let settled = false;
      const finish = (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (error) { this.child = null; this.ready = false; try { child.kill(); } catch {} reject(error); }
      };
      const timer = setTimeout(() => finish(new Error("voice bridge READY timeout")), this.timeoutMs);
      this.lines.on("line", (line) => {
        if (this.child !== child) return;
        if (line === "READY") {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          this.ready = true;
          this.previousOnPcm = this.rtp.onPcm;
          this.rtp.onPcm = this.onPcmForward;
          resolve(true);
          return;
        }
        if (this.ready && line.startsWith("PCM ")) {
          const samples = decodePcmLine(line);
          if (samples && this.rtp.sendPcm(samples)) this.noteFrame(this.frames.fromModule);
        }
      });
      child.stderr?.on("data", (chunk) => this.logger?.error?.("sip voice bridge: " + String(chunk).trim()));
      child.once("error", (error) => finish(error));
      child.once("exit", (code, signal) => {
        if (this.child === child) {
          this.child = null;
          this.ready = false;
          if (this.rtp.onPcm === this.onPcmForward) this.rtp.onPcm = this.previousOnPcm;
        }
        if (!settled) finish(new Error(`voice bridge exited before READY (${code ?? signal ?? "?"})`));
        else if (!this.stopping && code !== 0) this.logger?.error?.(`sip voice bridge exited (${code ?? signal ?? "?"})`);
      });
      child.stdin?.on("error", () => {});
      child.stdin.write(JSON.stringify(this.selection) + "\n");
    });
  }

  _sendToChild(samples) {
    if (!this.child || !this.ready) return false;
    try { this.child.stdin.write(encodePcmLine(samples)); return true; } catch { return false; }
  }

  async stop() {
    const child = this.child;
    this.stopping = true;
    this.ready = false;
    this.child = null;
    if (this.rtp.onPcm === this.onPcmForward) this.rtp.onPcm = this.previousOnPcm;
    try { this.lines?.close(); } catch {}
    if (!child) return;
    try { child.stdin.end("QUIT\n"); } catch {}
    await new Promise((resolve) => {
      if (child.exitCode !== null || child.exitCode === undefined && !child.pid) return resolve();
      const timer = setTimeout(() => { try { child.kill(); } catch {} resolve(); }, 500);
      child.once("exit", () => { clearTimeout(timer); resolve(); });
    });
  }
}

module.exports = { SipAudioBridge, encodePcmLine, decodePcmLine, moduleAudioSelection, probeSipAudio, DEFAULT_VOICE_BRIDGE, PCM_FRAME_SAMPLES };
