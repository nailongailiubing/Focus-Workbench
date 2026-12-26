import type { State } from '../core/model';
export type Result = {
  ok: boolean;
  state: State;
  banner: string;
  dataPath: string;
  message?: string;
  error?: string;
};
export type ClockResult = {
  timer: State['timer'];
  accentColor?: string;
  backgroundColor?: string;
  fontSize: number;
  clockStyle: State['settings']['clockStyle'];
  theme: State['settings']['theme'];
  error?: string;
};
declare global {
  interface Window {
    clockAPI: {
      request: (action: string, size?: { width: number; height: number }) => Promise<ClockResult>;
      subscribe: (callback: (result: ClockResult) => void) => () => void;
    };
    focusAPI: {
      request: (action: string, payload?: unknown) => Promise<Result>;
      subscribe: (callback: (result: Result) => void) => () => void;
    };
  }
}
