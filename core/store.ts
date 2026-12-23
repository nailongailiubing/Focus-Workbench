import fs from 'node:fs';
import path from 'node:path';
import { State, initialState, stateSchema } from './model';
export function atomicWrite(file: string, content: string) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  let fd: number | undefined;
  try {
    fd = fs.openSync(tmp, 'w', 0o600);
    fs.writeFileSync(fd, content, 'utf8');
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = undefined;
    fs.renameSync(tmp, file);
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
    if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
  }
}
export function parseState(text: string): State {
  if (Buffer.byteLength(text) > 50 * 1024 * 1024) throw Error('备份文件超过 50 MB');
  return stateSchema.parse(JSON.parse(text));
}
export class Store {
  file: string;
  warning = '';
  constructor(public dir: string) {
    this.file = path.join(dir, 'focus-data.json');
  }
  load(): State {
    if (!fs.existsSync(this.file)) {
      if (fs.existsSync(this.file + '.bak')) return this.loadBackup();
      return initialState();
    }
    try {
      return parseState(fs.readFileSync(this.file, 'utf8'));
    } catch {
      return this.loadBackup();
    }
  }
  private loadBackup() {
    if (fs.existsSync(this.file + '.bak')) {
      try {
        const state = parseState(fs.readFileSync(this.file + '.bak', 'utf8'));
        if (fs.existsSync(this.file))
          fs.copyFileSync(this.file, this.file + `.damaged-${Date.now()}`);
        atomicWrite(this.file, JSON.stringify(state));
        this.warning = '数据文件异常，已从上一次自动备份恢复。原文件已保留。';
        return state;
      } catch {
        throw Error('数据与自动备份均无法读取。为保护原数据，已停止启动。请恢复有效备份。');
      }
    }
    throw Error('无法读取数据文件，且没有自动备份。原文件未被覆盖。');
  }
  save(state: State) {
    stateSchema.parse(state);
    const json = JSON.stringify(state);
    if (fs.existsSync(this.file)) {
      const prev = fs.readFileSync(this.file, 'utf8');
      parseState(prev);
      atomicWrite(this.file + '.bak', prev);
    }
    atomicWrite(this.file, json);
  }
  backup(state: State, file: string) {
    atomicWrite(file, JSON.stringify(state, null, 2));
  }
}
export function csv(rows: unknown[][]) {
  return (
    '\uFEFF' +
    rows
      .map((row) =>
        row
          .map((v) => {
            let s = v == null ? '' : String(v);
            if (/^[=+@\-\t\r]/.test(s)) s = "'" + s;
            return '"' + s.replace(/"/g, '""') + '"';
          })
          .join(','),
      )
      .join('\r\n')
  );
}
