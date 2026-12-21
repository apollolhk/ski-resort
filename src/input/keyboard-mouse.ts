import type {
  AssistMode,
  CameraPreset,
  InputProvider,
  SkierControlInput,
  SpawnId,
} from '../core/types';

export interface HotkeyCallbacks {
  onCycleCamera(): void;
  onSelectCamera(preset: CameraPreset): void;
  onToggleXray(): void;
  onToggleReplay(): void;
  onRecover(): void;
  onSelectSpawn(id: SpawnId): void;
  onToggleAssist(): void;
  onToggleHelp(): void;
  onToggleMouseControl?(): void;
  onToggleComGuide?(): void;
  onCalibratePose?(): void;
}

const EDGE_RAMP_UP = 1 / 0.18;     // ~0.18s to full edge
const EDGE_RAMP_DOWN = 1 / 0.14;   // snappy return to neutral
const ROTARY_RAMP_UP = 1 / 0.16;
const ROTARY_RAMP_DOWN = 1 / 0.13;
const FLEX_RAMP_UP = 1 / 0.18;
const FLEX_RAMP_DOWN = 1 / 0.16;
const FOREAFT_RAMP_UP = 1 / 0.16;
const FOREAFT_RAMP_DOWN = 1 / 0.14;
const WEDGE_OPEN_RATE = 125;       // deg/s (~0.29s to 36°)
const WEDGE_CLOSE_RATE = 135;      // deg/s smooth release for Wedge Christie
const WEIGHT_RAMP_RATE = 1 / 0.12;
const UNWEIGHT_DURATION = 0.32;    // 0.32s up-unweighting pulse on Space release
const MAX_WEDGE_DEG = 36;

function approach(current: number, target: number, rate: number, dt: number): number {
  const delta = target - current;
  const maxStep = rate * dt;
  if (Math.abs(delta) <= maxStep) return target;
  return current + Math.sign(delta) * maxStep;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as { tagName?: string; isContentEditable?: boolean };
  if (el.isContentEditable) return true;
  const tag = el.tagName?.toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

export class KeyboardMouseProvider implements InputProvider {
  readonly id = 'keyboard-mouse';
  readonly label = '鍵盤與滑鼠';
  readonly active = true;

  private readonly canvas: HTMLElement;
  private readonly callbacks: HotkeyCallbacks;
  private readonly getAssistMode: () => AssistMode;
  private readonly keyTarget: EventTarget;

  private readonly keys = new Set<string>();
  private mouseControlEnabled = true;
  private mouseActive = false;
  private mouseNormX = 0; // -1 (left) .. +1 (right)
  private mouseNormY = 0; // -1 (bottom/backseat) .. +1 (top/shin-press)
  private mouseLeftHeld = false;
  private mouseRightHeld = false;
  private edgeInput = 0;
  private rotaryInput = 0;
  private wedgeTargetDeg = 0;
  private baseWedgeDeg = 0;
  private flexInput = 0;
  private unweightTimer = 0;
  private foreAftInput = 0;
  private weightBiasTarget = 0;
  private weightBiasInput = 0;
  private lastTurnDir = 1;
  private pendingPolePlant = false;

  private readonly onKeyDown: (e: Event) => void;
  private readonly onKeyUp: (e: Event) => void;
  private readonly onBlur: () => void;
  private readonly onMouseMove: (e: Event) => void;
  private readonly onMouseDown: (e: Event) => void;
  private readonly onMouseUp: (e: Event) => void;
  private readonly onContextMenu: (e: Event) => void;
  private readonly onWheel: (e: Event) => void;

  constructor(
    canvas: HTMLElement,
    callbacks: HotkeyCallbacks,
    getAssistMode: () => AssistMode,
    keyTarget?: EventTarget
  ) {
    this.canvas = canvas;
    this.callbacks = callbacks;
    this.getAssistMode = getAssistMode;
    this.keyTarget = keyTarget ?? (typeof window !== 'undefined' ? window : canvas);

    this.onKeyDown = (ev: Event) => this.handleKeyDown(ev as KeyboardEvent);
    this.onKeyUp = (ev: Event) => this.handleKeyUp(ev as KeyboardEvent);
    this.onBlur = () => this.clearHeldKeys();
    this.onMouseMove = (ev: Event) => this.handleMouseMove(ev as MouseEvent);
    this.onMouseDown = (ev: Event) => this.handleMouseDown(ev as MouseEvent);
    this.onMouseUp = (ev: Event) => this.handleMouseUp(ev as MouseEvent);
    this.onContextMenu = (ev: Event) => {
      if (this.mouseControlEnabled) {
        ev.preventDefault?.();
      }
    };
    this.onWheel = (ev: Event) => this.handleWheel(ev as WheelEvent);

    this.keyTarget.addEventListener('keydown', this.onKeyDown);
    this.keyTarget.addEventListener('keyup', this.onKeyUp);
    this.keyTarget.addEventListener('blur', this.onBlur);
    this.canvas.addEventListener('mousemove', this.onMouseMove);
    this.canvas.addEventListener('mousedown', this.onMouseDown);
    this.keyTarget.addEventListener('mouseup', this.onMouseUp);
    this.canvas.addEventListener('contextmenu', this.onContextMenu);
    this.canvas.addEventListener('wheel', this.onWheel, { passive: false });
  }

  getMouseControlEnabled(): boolean {
    return this.mouseControlEnabled;
  }

  setMouseControlEnabled(enabled: boolean): void {
    this.mouseControlEnabled = enabled;
    if (!enabled) {
      this.mouseLeftHeld = false;
      this.mouseRightHeld = false;
      this.mouseActive = false;
    }
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (isEditableTarget(e.target)) return;

    const code = e.code;
    const isFirstPress = !e.repeat && !this.keys.has(code);

    if (
      code === 'Space' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Tab'
    ) {
      e.preventDefault?.();
    }

    this.keys.add(code);

    if (!isFirstPress) return;

    // Hotkeys
    switch (code) {
      case 'KeyC':
        this.callbacks.onCycleCamera();
        return;
      case 'Digit1':
        this.callbacks.onSelectSpawn('green_top');
        return;
      case 'Digit2':
        this.callbacks.onSelectSpawn('mid_blue');
        return;
      case 'Digit3':
        this.callbacks.onSelectSpawn('black_top');
        return;
      case 'Digit4':
        this.callbacks.onSelectSpawn('summit');
        return;
      case 'KeyX':
        this.callbacks.onToggleXray();
        return;
      case 'Tab':
        this.callbacks.onToggleReplay();
        return;
      case 'KeyR':
        this.callbacks.onRecover();
        return;
      case 'KeyP':
        this.callbacks.onToggleAssist();
        return;
      case 'KeyH':
        this.callbacks.onToggleHelp();
        return;
      case 'KeyG':
        this.callbacks.onToggleMouseControl?.();
        return;
      case 'KeyL':
        this.callbacks.onToggleComGuide?.();
        return;
      case 'KeyK':
        this.callbacks.onCalibratePose?.();
        return;
      case 'KeyF':
        this.pendingPolePlant = true;
        return;
      case 'KeyM':
        this.weightBiasTarget = 0;
        return;
      case 'BracketLeft':
        this.baseWedgeDeg = clamp(this.baseWedgeDeg - 4, 0, MAX_WEDGE_DEG);
        return;
      case 'BracketRight':
        this.baseWedgeDeg = clamp(this.baseWedgeDeg + 4, 0, MAX_WEDGE_DEG);
        return;
      case 'KeyW':
      case 'ArrowUp':
        // Tapping W while straight fires polePlantTrigger for flat double-poling
        if (Math.abs(this.edgeInput) < 0.25) {
          this.pendingPolePlant = true;
        }
        return;
      default:
        break;
    }
  }

  private triggerUnweightPulse(): void {
    this.unweightTimer = UNWEIGHT_DURATION;
    this.flexInput = -0.9;

    const turning =
      Math.abs(this.edgeInput) > 0.15 ||
      this.keys.has('KeyA') ||
      this.keys.has('KeyD') ||
      this.keys.has('ArrowLeft') ||
      this.keys.has('ArrowRight');
    if (this.getAssistMode() === 'assisted' && turning) {
      this.pendingPolePlant = true;
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    const code = e.code;
    const wasHeld = this.keys.delete(code);

    if (code === 'Space' && wasHeld) {
      this.triggerUnweightPulse();
    }
  }

  private handleMouseMove(e: MouseEvent): void {
    const rect = this.canvas.getBoundingClientRect?.();
    if (!rect || rect.width <= 0) return;
    const relX = (e.clientX - rect.left) / rect.width;

    if (this.getAssistMode() === 'pro') {
      this.weightBiasTarget = clamp((relX - 0.5) * 2, -1, 1);
      return;
    }

    if (this.mouseControlEnabled && rect.height > 0) {
      const relY = (e.clientY - rect.top) / rect.height;
      this.mouseActive = true;
      this.mouseNormX = clamp((relX - 0.5) * 2, -1, 1);
      // Top of screen = +1 (shin pressed forward), bottom = -1 (backseat)
      this.mouseNormY = clamp((0.5 - relY) * 2, -1, 1);
    }
  }

  private handleMouseDown(e: MouseEvent): void {
    if (e.button === 1) {
      e.preventDefault?.();
      this.weightBiasTarget = 0;
      return;
    }
    if (!this.mouseControlEnabled) return;
    if (e.button === 0) {
      this.mouseLeftHeld = true;
    } else if (e.button === 2) {
      e.preventDefault?.();
      this.mouseRightHeld = true;
    }
  }

  private handleMouseUp(e: MouseEvent): void {
    if (e.button === 0 && this.mouseLeftHeld) {
      this.mouseLeftHeld = false;
      this.triggerUnweightPulse();
    } else if (e.button === 2 && this.mouseRightHeld) {
      this.mouseRightHeld = false;
    }
  }

  private handleWheel(e: WheelEvent): void {
    e.preventDefault?.();
    const step = e.deltaY > 0 ? 3 : -3;
    this.baseWedgeDeg = clamp(this.baseWedgeDeg + step, 0, MAX_WEDGE_DEG);
  }

  private clearHeldKeys(): void {
    this.keys.clear();
    this.mouseLeftHeld = false;
    this.mouseRightHeld = false;
  }

  reset(): void {
    this.keys.clear();
    this.mouseActive = false;
    this.mouseNormX = 0;
    this.mouseNormY = 0;
    this.mouseLeftHeld = false;
    this.mouseRightHeld = false;
    this.edgeInput = 0;
    this.rotaryInput = 0;
    this.wedgeTargetDeg = 0;
    this.baseWedgeDeg = 0;
    this.flexInput = 0;
    this.unweightTimer = 0;
    this.foreAftInput = 0;
    this.weightBiasTarget = 0;
    this.weightBiasInput = 0;
    this.pendingPolePlant = false;
  }

  poll(dt: number): Partial<SkierControlInput> {
    const safeDt = Math.max(0, Math.min(dt, 0.1));

    const shiftHeld = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const leftHeld = this.keys.has('KeyA') || this.keys.has('ArrowLeft');
    const rightHeld = this.keys.has('KeyD') || this.keys.has('ArrowRight');
    const qHeld = this.keys.has('KeyQ');
    const eHeld = this.keys.has('KeyE');
    const wHeld = this.keys.has('KeyW') || this.keys.has('ArrowUp');
    const sHeld = this.keys.has('KeyS') || this.keys.has('ArrowDown');
    const vHeld = this.keys.has('KeyV');
    const spaceHeld = this.keys.has('Space');
    const hockeyBrakeHeld = this.keys.has('KeyB') || (shiftHeld && sHeld);

    // Helper for smooth deadzone mapping
    const applyDeadzone = (v: number, dz: number): number => {
      if (Math.abs(v) <= dz) return 0;
      return (Math.sign(v) * (Math.abs(v) - dz)) / (1 - dz);
    };

    const useMouse = this.mouseControlEnabled && this.mouseActive;

    // 1. Edge input (A/D or Left/Right; falls back to mouse X when mouse control enabled)
    let edgeTarget = (rightHeld ? 1 : 0) - (leftHeld ? 1 : 0);
    if (edgeTarget === 0 && useMouse) {
      edgeTarget = clamp(applyDeadzone(this.mouseNormX, 0.06) * 1.15, -1, 1);
    }

    // 2. Rotary / Pivot input (Q/E or Shift + A/D)
    let rotaryTarget = (eHeld ? 1 : 0) - (qHeld ? 1 : 0);
    if (rotaryTarget === 0 && shiftHeld && edgeTarget !== 0) {
      rotaryTarget = edgeTarget;
    }

    if (edgeTarget !== 0) {
      this.lastTurnDir = Math.sign(edgeTarget);
    } else if (rotaryTarget !== 0) {
      this.lastTurnDir = Math.sign(rotaryTarget);
    }

    // 3. Hockey brake biases rotary & edge into a crisp sideways stop
    if (hockeyBrakeHeld) {
      const dir =
        rotaryTarget !== 0
          ? Math.sign(rotaryTarget)
          : edgeTarget !== 0
            ? Math.sign(edgeTarget)
            : this.lastTurnDir;
      rotaryTarget = dir;
      edgeTarget = dir * 0.85;
    }

    this.edgeInput = approach(
      this.edgeInput,
      edgeTarget,
      edgeTarget !== 0 ? EDGE_RAMP_UP : EDGE_RAMP_DOWN,
      safeDt
    );

    this.rotaryInput = approach(
      this.rotaryInput,
      rotaryTarget,
      rotaryTarget !== 0 ? ROTARY_RAMP_UP : ROTARY_RAMP_DOWN,
      safeDt
    );

    // 4. Snowplow Wedge (V held or Right Mouse held -> 36°, release -> baseWedgeDeg)
    const wedgeHeld = vHeld || (this.mouseControlEnabled && this.mouseRightHeld);
    const desiredWedge = wedgeHeld ? MAX_WEDGE_DEG : this.baseWedgeDeg;
    const wedgeRate = desiredWedge >= this.wedgeTargetDeg ? WEDGE_OPEN_RATE : WEDGE_CLOSE_RATE;
    this.wedgeTargetDeg = approach(this.wedgeTargetDeg, desiredWedge, wedgeRate, safeDt);

    // 5. Flex / Extend Unweighting (Space or Left Mouse crouch -> release 0.32s up-unweighting pulse)
    const crouchHeld = spaceHeld || (this.mouseControlEnabled && this.mouseLeftHeld);
    if (crouchHeld) {
      this.unweightTimer = 0;
      this.flexInput = approach(this.flexInput, 0.85, FLEX_RAMP_UP, safeDt);
    } else if (this.unweightTimer > 0) {
      this.unweightTimer = Math.max(0, this.unweightTimer - safeDt);
      this.flexInput = -0.9 * (this.unweightTimer / UNWEIGHT_DURATION);
    } else {
      this.flexInput = approach(this.flexInput, 0, FLEX_RAMP_DOWN, safeDt);
    }

    // 6. Fore-Aft Balance (W/S or Up/Down; or Mouse Y in mouse control mode)
    let foreTarget = (wHeld ? 0.75 : 0) - (sHeld && !shiftHeld ? 0.75 : 0);
    if (foreTarget === 0 && useMouse) {
      foreTarget = clamp(applyDeadzone(this.mouseNormY, 0.08) * 0.9, -0.85, 0.85);
    }
    this.foreAftInput = approach(
      this.foreAftInput,
      foreTarget,
      foreTarget !== 0 ? FOREAFT_RAMP_UP : FOREAFT_RAMP_DOWN,
      safeDt
    );

    // 7. Pro-mode Weight Transfer
    const assistMode = this.getAssistMode();
    if (assistMode === 'pro') {
      this.weightBiasInput = approach(
        this.weightBiasInput,
        this.weightBiasTarget,
        WEIGHT_RAMP_RATE,
        safeDt
      );
    } else {
      this.weightBiasInput = 0;
    }

    // 8. One-shot pole plant trigger
    const polePlantTrigger = this.pendingPolePlant;
    this.pendingPolePlant = false;

    return {
      edgeInput: this.edgeInput,
      rotaryInput: this.rotaryInput,
      wedgeTargetDeg: this.wedgeTargetDeg,
      flexInput: this.flexInput,
      foreAftInput: this.foreAftInput,
      weightBiasInput: this.weightBiasInput,
      torsoCounterInput: 0,
      polePlantTrigger,
      hockeyBrakeHeld,
    };
  }

  dispose(): void {
    this.keyTarget.removeEventListener('keydown', this.onKeyDown);
    this.keyTarget.removeEventListener('keyup', this.onKeyUp);
    this.keyTarget.removeEventListener('blur', this.onBlur);
    this.canvas.removeEventListener('mousemove', this.onMouseMove);
    this.canvas.removeEventListener('mousedown', this.onMouseDown);
    this.keyTarget.removeEventListener('mouseup', this.onMouseUp);
    this.canvas.removeEventListener('contextmenu', this.onContextMenu);
    this.canvas.removeEventListener('wheel', this.onWheel);
    this.keys.clear();
  }
}
