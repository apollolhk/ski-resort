import type {
  AssistMode,
  InputProvider,
  SkierControlInput,
} from '../core/types';
import { GamepadProvider } from './gamepad';
import { KeyboardMouseProvider, type HotkeyCallbacks } from './keyboard-mouse';

export type { HotkeyCallbacks };

export interface InputManager {
  poll(dt: number): SkierControlInput;
  getAssistMode(): AssistMode;
  setAssistMode(m: AssistMode): void;
  getMouseControlEnabled(): boolean;
  setMouseControlEnabled(enabled: boolean): void;
  registerProvider(provider: InputProvider): void;
  unregisterProvider(id: string): void;
  getProviders(): readonly InputProvider[];
  resetState(): void;
  dispose(): void;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function pickStrongerAxis(current: number, candidate: number | undefined): number {
  if (candidate === undefined || Number.isNaN(candidate)) return current;
  return Math.abs(candidate) > Math.abs(current) ? candidate : current;
}

export function createInputManager(
  canvas: HTMLElement,
  callbacks: HotkeyCallbacks
): InputManager {
  let assistMode: AssistMode = 'assisted';
  const providers: InputProvider[] = [];

  const kbMouse = new KeyboardMouseProvider(canvas, callbacks, () => assistMode);
  const gamepad = new GamepadProvider();
  providers.push(kbMouse, gamepad);

  const registerProvider = (provider: InputProvider): void => {
    const idx = providers.findIndex((p) => p.id === provider.id);
    if (idx >= 0) {
      providers[idx] = provider;
    } else {
      providers.push(provider);
    }
  };

  const unregisterProvider = (id: string): void => {
    const idx = providers.findIndex((p) => p.id === id);
    if (idx >= 0) {
      providers.splice(idx, 1);
    }
  };

  const poll = (dt: number): SkierControlInput => {
    const out: SkierControlInput = {
      edgeInput: 0,
      rotaryInput: 0,
      wedgeTargetDeg: 0,
      flexInput: 0,
      foreAftInput: 0,
      weightBiasInput: 0,
      torsoCounterInput: 0,
      polePlantTrigger: false,
      hockeyBrakeHeld: false,
      assistMode,
    };

    for (const provider of providers) {
      if (!provider.active) continue;
      const p = provider.poll(dt);
      if (!p) continue;

      out.edgeInput = pickStrongerAxis(out.edgeInput, p.edgeInput);
      out.rotaryInput = pickStrongerAxis(out.rotaryInput, p.rotaryInput);
      if (p.wedgeTargetDeg !== undefined && !Number.isNaN(p.wedgeTargetDeg)) {
        out.wedgeTargetDeg = Math.max(out.wedgeTargetDeg, p.wedgeTargetDeg);
      }
      out.flexInput = pickStrongerAxis(out.flexInput, p.flexInput);
      out.foreAftInput = pickStrongerAxis(out.foreAftInput, p.foreAftInput);
      out.weightBiasInput = pickStrongerAxis(out.weightBiasInput, p.weightBiasInput);
      out.torsoCounterInput = pickStrongerAxis(out.torsoCounterInput, p.torsoCounterInput);
      if (p.polePlantTrigger) out.polePlantTrigger = true;
      if (p.hockeyBrakeHeld) out.hockeyBrakeHeld = true;
    }

    out.edgeInput = clamp(out.edgeInput, -1, 1);
    out.rotaryInput = clamp(out.rotaryInput, -1, 1);
    out.wedgeTargetDeg = clamp(out.wedgeTargetDeg, 0, 40);
    out.flexInput = clamp(out.flexInput, -1, 1);
    out.foreAftInput = clamp(out.foreAftInput, -1, 1);
    out.weightBiasInput = clamp(out.weightBiasInput, -1, 1);
    out.torsoCounterInput = clamp(out.torsoCounterInput, -1, 1);
    out.assistMode = assistMode;

    return out;
  };

  return {
    poll,
    getAssistMode: () => assistMode,
    setAssistMode: (m: AssistMode) => {
      assistMode = m;
    },
    getMouseControlEnabled: () => kbMouse.getMouseControlEnabled(),
    setMouseControlEnabled: (enabled: boolean) => {
      kbMouse.setMouseControlEnabled(enabled);
    },
    registerProvider,
    unregisterProvider,
    getProviders: () => providers.slice(),
    resetState: () => {
      kbMouse.reset();
      gamepad.reset();
    },
    dispose: () => {
      for (const provider of providers) {
        provider.dispose();
      }
      providers.length = 0;
    },
  };
}
