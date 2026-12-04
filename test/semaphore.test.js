// SPDX-FileCopyrightText: Copyright (c) 2026 Yegor Bugayenko
// SPDX-License-Identifier: MIT

import { spawn, spawnSync } from 'node:child_process';
import { mkdtemp, writeFile, readFile, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { assertThat, promiseThat, equalTo, rejected, fulfilled } from 'hamjest';
import { semaphore } from '../src/semaphore.js';

describe('semaphore', () => {
  it('writes the process identifier into the file when acquired', async () => {
    const file = join(await mkdtemp(join(tmpdir(), 'jinka-')), `${randomUUID()}.txt`);
    await semaphore(file).acquire();
    assertThat('process identifier was not written', await readFile(file, 'utf8'), equalTo(String(process.pid)));
  });
  it('creates missing parent directories when acquired', async () => {
    const file = join(await mkdtemp(join(tmpdir(), 'jinka-')), randomUUID(), randomUUID(), 'pid.txt');
    await semaphore(file).acquire();
    await promiseThat('parent directories were not created', access(file), fulfilled());
  });
  it('refuses to acquire when the file already exists', async () => {
    const file = join(await mkdtemp(join(tmpdir(), 'jinka-')), `${randomUUID()}.txt`);
    await writeFile(file, randomUUID());
    await promiseThat('semaphore was acquired twice', semaphore(file).acquire(), rejected());
  });
  it('dont touch the file of another owner when refused', async () => {
    const file = join(await mkdtemp(join(tmpdir(), 'jinka-')), `${randomUUID()}.txt`);
    const owner = randomUUID();
    await writeFile(file, owner);
    await semaphore(file).acquire().catch(() => {});
    assertThat('file of another owner was changed', await readFile(file, 'utf8'), equalTo(owner));
  });
  it('deletes the file when released', async () => {
    const file = join(await mkdtemp(join(tmpdir(), 'jinka-')), `${randomUUID()}.txt`);
    const s = semaphore(file);
    await s.acquire();
    s.release();
    await promiseThat('file was not deleted', access(file), rejected());
  });
  it('acquires again after being released', async () => {
    const file = join(await mkdtemp(join(tmpdir(), 'jinka-')), `${randomUUID()}.txt`);
    const s = semaphore(file);
    await s.acquire();
    s.release();
    await promiseThat('semaphore was not acquired again', semaphore(file).acquire(), fulfilled());
  });
  it('starts when the file records a process that is not running', async () => {
    const file = join(await mkdtemp(join(tmpdir(), 'jinka-')), `${randomUUID()}.txt`);
    await writeFile(file, String(spawnSync(process.execPath, ['-e', '']).pid));
    await promiseThat('semaphore was not acquired over a stale file', semaphore(file).acquire(), fulfilled());
    assertThat('stale process identifier was not replaced', await readFile(file, 'utf8'), equalTo(String(process.pid)));
  });
  it('refuses to start when the file records a running process', async () => {
    const file = join(await mkdtemp(join(tmpdir(), 'jinka-')), `${randomUUID()}.txt`);
    const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 30000)']);
    try {
      await writeFile(file, String(child.pid));
      await promiseThat('semaphore was acquired while another process runs', semaphore(file).acquire(), rejected());
      assertThat('file of a running process was changed', await readFile(file, 'utf8'), equalTo(String(child.pid)));
    } finally {
      child.kill();
    }
  });
});
