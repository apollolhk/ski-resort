import type { ReplaySnapshot } from '../core/types';

export type PlaybackRate = 1 | 0.5 | 0.25;

function cloneSnapshot(snapshot: ReplaySnapshot): ReplaySnapshot {
  if (typeof structuredClone === 'function') {
    return structuredClone(snapshot);
  }
  return JSON.parse(JSON.stringify(snapshot)) as ReplaySnapshot;
}

export class ReplayController {
  private readonly capacity: number;
  private readonly sampleHz: number;
  private readonly buffer: (ReplaySnapshot | null)[];
  private head = 0;
  private count = 0;

  private _isReplaying = false;
  playing = false;
  rate: PlaybackRate = 1;
  private _currentIndex = 0;
  private _currentTime = 0;

  constructor(maxSeconds = 10, sampleHz = 60) {
    this.sampleHz = Math.max(1, sampleHz);
    this.capacity = Math.max(1, Math.round(maxSeconds * this.sampleHz));
    this.buffer = new Array<ReplaySnapshot | null>(this.capacity).fill(null);
  }

  get isReplaying(): boolean {
    return this._isReplaying;
  }

  get frameCount(): number {
    return this.count;
  }

  get currentIndex(): number {
    return this._currentIndex;
  }

  get duration(): number {
    if (this.count <= 1) return 0;
    const first = this.getFrame(0);
    const last = this.getFrame(this.count - 1);
    if (first && last && last.time > first.time) {
      return last.time - first.time;
    }
    return (this.count - 1) / this.sampleHz;
  }

  get currentTime(): number {
    return this._currentTime;
  }

  set currentTime(t: number) {
    const dur = this.duration;
    if (dur <= 0 || this.count <= 1) {
      this._currentTime = 0;
      this._currentIndex = 0;
      return;
    }
    const clamped = Math.max(0, Math.min(dur, t));
    this._currentTime = clamped;
    this._currentIndex = Math.max(
      0,
      Math.min(this.count - 1, Math.round((clamped / dur) * (this.count - 1)))
    );
  }

  private getFrame(logicalIndex: number): ReplaySnapshot | null {
    if (this.count === 0) return null;
    const clamped = Math.max(0, Math.min(this.count - 1, logicalIndex));
    const oldest = (this.head - this.count + this.capacity) % this.capacity;
    const physical = (oldest + clamped) % this.capacity;
    return this.buffer[physical];
  }

  record(snapshot: ReplaySnapshot): void {
    if (this._isReplaying) return;
    this.buffer[this.head] = cloneSnapshot(snapshot);
    this.head = (this.head + 1) % this.capacity;
    if (this.count < this.capacity) {
      this.count++;
    }
  }

  clear(): void {
    this.buffer.fill(null);
    this.head = 0;
    this.count = 0;
    this._isReplaying = false;
    this.playing = false;
    this._currentIndex = 0;
    this._currentTime = 0;
  }

  enterReplay(): boolean {
    if (this.count === 0) return false;
    this._isReplaying = true;
    this.playing = true;
    this._currentIndex = 0;
    this._currentTime = 0;
    return true;
  }

  exitReplay(): void {
    this._isReplaying = false;
    this.playing = false;
  }

  stepPlayback(dt: number): ReplaySnapshot | null {
    if (!this._isReplaying || this.count === 0) return null;
    const dur = this.duration;

    if (this.playing && dt > 0 && dur > 0) {
      let nextTime = this._currentTime + dt * this.rate;
      if (nextTime > dur) {
        nextTime = nextTime % dur;
      }
      this._currentTime = nextTime;
      this._currentIndex = Math.max(
        0,
        Math.min(this.count - 1, Math.round((nextTime / dur) * (this.count - 1)))
      );
    }

    return this.getFrame(this._currentIndex);
  }

  seekNormalized(u: number): ReplaySnapshot | null {
    if (this.count === 0) return null;
    const clamped = Math.max(0, Math.min(1, u));
    this._currentIndex = this.count > 1 ? Math.round(clamped * (this.count - 1)) : 0;
    this._currentTime = clamped * this.duration;
    return this.getFrame(this._currentIndex);
  }

  stepFrames(delta: number): ReplaySnapshot | null {
    if (this.count === 0) return null;
    this.playing = false;
    const nextIdx = Math.max(
      0,
      Math.min(this.count - 1, this._currentIndex + Math.trunc(delta))
    );
    this._currentIndex = nextIdx;
    this._currentTime = this.count > 1 ? (nextIdx / (this.count - 1)) * this.duration : 0;
    return this.getFrame(this._currentIndex);
  }
}
