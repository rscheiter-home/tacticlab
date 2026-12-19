import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';

import type { EngineTransport } from '../../src/engine/EngineService';

/** Runs the same vendored Stockfish build that ships in the app, as a Node child process. */
export const ENGINE_JS = `${__dirname}/../../vendor/stockfish/stockfish-19-lite-single.js`;

export class NodeEngineTransport implements EngineTransport {
  sent: string[] = [];
  private child: ChildProcessWithoutNullStreams | null = null;

  async start(h: Parameters<EngineTransport['start']>[0]): Promise<void> {
    this.dispose();
    const child = spawn(process.execPath, [ENGINE_JS]);
    this.child = child;
    let rest = '';
    child.stdout.on('data', (d: Buffer) => {
      const parts = (rest + d.toString()).split('\n');
      rest = parts.pop()!;
      for (const l of parts) h.onLine(l);
    });
    child.on('exit', (code) => {
      if (this.child === child) h.onError(`engine exited (${code})`);
    });
  }

  send(commands: string[]): void {
    this.sent.push(...commands);
    this.child?.stdin.write(commands.map((c) => `${c}\n`).join(''));
  }

  kill(): void {
    this.child?.kill('SIGKILL');
  }

  dispose(): void {
    const c = this.child;
    this.child = null;
    c?.kill();
  }
}
