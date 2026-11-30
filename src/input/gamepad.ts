import type { InputProvider, SkierControlInput } from '../core/types';

const STICK_DEADZONE = 0.12;
const MAX_WEDGE_DEG = 36;
const UNWEIGHT_DURATION = 0.32;

function applyDeadzone(v: number, dz = STICK_DEADZONE): number {
  const abs = Math.abs(v);
  if (abs <= dz) return 0;
  return Math.sign(v) * ((abs - dz) / (1 - dz));
}

function getPrimaryGamepad(): Gamepad | null {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
    return null;
  }
  const pads = navigator.getGamepads();
  if (!pads) return null;
  for (let i = 0; i < pads.length; i++) {
    const pad = pads[i];
    if (pad && pad.connected) return pad;
  }
  return null;
}

export class GamepadProvider implements InputProvider {
  readonly id = 'gamepad';
  readonly label = '遊戲手把';

  private prevSouthPressed = false;
  private prevRbPressed = false;
  private unweightTimer = 0;
  private flexInput = 0;

  get active(): boolean {
    return getPrimaryGamepad() !== null;
  }

  reset(): void {
    this.prevSouthPressed = false;
    this.prevRbPressed = false;
    this.unweightTimer = 0;
    this.flexInput = 0;
  }

  poll(dt: number): Partial<SkierControlInput> {
    const pad = getPrimaryGamepad();
    if (!pad) return {};

    const safeDt = Math.max(0, Math.min(dt, 0.1));
    const edgeInput = applyDeadzone(pad.axes[0] ?? 0);
    // Stick forward (up) is negative on standard gamepads -> +foreAftInput
    const foreAftInput = applyDeadzone(-(pad.axes[1] ?? 0));
    const rotaryInput = applyDeadzone(pad.axes[2] ?? 0);

    const ltValue = pad.buttons[6]?.value ?? 0;
    const wedgeTargetDeg = ltValue > 0.05 ? ltValue * MAX_WEDGE_DEG : 0;

    const southPressed = Boolean(pad.buttons[0]?.pressed);
    const eastPressed = Boolean(pad.buttons[1]?.pressed);
    const rbPressed = Boolean(pad.buttons[5]?.pressed);

    if (southPressed) {
      this.unweightTimer = 0;
      this.flexInput = Math.min(0.85, this.flexInput + safeDt * 5);
    } else if (this.prevSouthPressed && !southPressed) {
      this.unweightTimer = UNWEIGHT_DURATION;
      this.flexInput = -0.9;
    } else if (this.unweightTimer > 0) {
      this.unweightTimer = Math.max(0, this.unweightTimer - safeDt);
      this.flexInput = -0.9 * (this.unweightTimer / UNWEIGHT_DURATION);
    } else {
      const step = safeDt * 6;
      this.flexInput = Math.abs(this.flexInput) <= step ? 0 : this.flexInput - Math.sign(this.flexInput) * step;
    }

    const polePlantTrigger = rbPressed && !this.prevRbPressed;

    this.prevSouthPressed = southPressed;
    this.prevRbPressed = rbPressed;

    return {
      edgeInput,
      rotaryInput,
      wedgeTargetDeg,
      flexInput: this.flexInput,
      foreAftInput,
      polePlantTrigger,
      hockeyBrakeHeld: eastPressed,
    };
  }

  dispose(): void {
    this.reset();
  }
}
