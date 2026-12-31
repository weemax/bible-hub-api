import { encode } from "@toon-format/toon";
import { sep } from "node:path";

export type OutputWriter = (chunk: string) => void;

export function collapseHomePath(targetPath: string, homeDir: string): string {
  if (!homeDir) {
    return targetPath;
  }
  const normalizedHome = homeDir.endsWith(sep)
    ? homeDir.slice(0, -1)
    : homeDir;
  if (targetPath === normalizedHome) {
    return "~";
  }
  if (targetPath.startsWith(`${normalizedHome}${sep}`)) {
    return `~${targetPath.slice(normalizedHome.length)}`;
  }
  return targetPath;
}

export function formatOutput(data: unknown, asJson: boolean): string {
  if (asJson) {
    return `${JSON.stringify(data, null, 2)}\n`;
  }
  return `${encode(data)}\n`;
}

export function writeStructured(
  stdout: OutputWriter,
  data: unknown,
  asJson: boolean,
): void {
  stdout(formatOutput(data, asJson));
}
