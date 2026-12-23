import { contextBridge, ipcRenderer, webUtils } from "electron";
contextBridge.exposeInMainWorld("topsl", {
  command: async (command: unknown) => {
    const result = await ipcRenderer.invoke("topsl:command", command);
    if (result.error) throw new Error(result.error);
    return result.value;
  },
  subscribe: (callback: (event: unknown) => void) => {
    const listener = (_event: unknown, data: unknown) => callback(data);
    ipcRenderer.on("topsl:event", listener);
    return () => ipcRenderer.removeListener("topsl:event", listener);
  },
  // Read-only: where a dropped or pasted file is on disk, "" when it has no
  // file. A sandboxed renderer cannot read File.path itself.
  pathForFile: (file: File): string => {
    try {
      return webUtils.getPathForFile(file);
    } catch {
      return "";
    }
  },
});
