export interface OutputRecorder {
  stdout: (chunk: string) => void;
  stderr: (chunk: string) => void;
  getStdout: () => string;
  getStderr: () => string;
}

export function createRecorder(): OutputRecorder {
  let stdout = "";
  let stderr = "";
  return {
    stdout: (chunk: string) => {
      stdout += chunk;
    },
    stderr: (chunk: string) => {
      stderr += chunk;
    },
    getStdout: () => stdout,
    getStderr: () => stderr,
  };
}
