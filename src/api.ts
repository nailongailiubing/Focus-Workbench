import type { State } from '../core/model';
export type Result = {
  ok: boolean;
  clockOpen: boolean;
  state: State;
  banner: string;
  dataPath: string;
  message?: string;
  error?: string;
};
export type ClockResult = {
  timer: State['timer'];
  backgroundColor?: string;
  fontSize: number;
  clockStyle: State['settings']['clockStyle'];
  theme: State['settings']['theme'];
  error?: string;
};
declare global {
  interface Window {
    clockAPI: {
      request: (action: string, size?: import('../core/clock-size').Resize) => Promise<ClockResult>;
      subscribe: (callback: (result: ClockResult) => void) => () => void;
    };
    focusAPI: {
      request: (action: string, payload?: unknown) => Promise<Result>;
      subscribe: (callback: (result: Result) => void) => () => void;
    };
  }
}
