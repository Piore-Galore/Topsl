import type { Command } from "../../../packages/domain/commands";
declare global {
  interface Window {
    topsl: {
      command: (command: Command) => Promise<any>;
      subscribe: (callback: (event: any) => void) => () => void;
      /** The path on disk of a dropped or pasted file; "" when it has none. */
      pathForFile?: (file: File) => string;
    };
  }
}
export {};
