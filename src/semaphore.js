// SPDX-FileCopyrightText: Copyright (c) 2026 Yegor Bugayenko
// SPDX-License-Identifier: MIT

import { rmSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

export const semaphore = (file) => {
  const busy = () => new Error(`Another jinka is running, because the file ${file} already exists`);
  const alive = (pid) => {
    try {
      process.kill(pid, 0);
      return true;
    } catch (e) {
      return e.code === 'EPERM';
    }
  };
  const owner = async () => {
    const text = await readFile(file, 'utf8').catch(() => null);
    if (text === null) {
      return null;
    }
    const pid = Number(text.trim());
    if (!/^\d+$/.test(text.trim()) || pid <= 0 || alive(pid)) {
      throw busy();
    }
    return pid;
  };
  return Object.freeze({
    acquire: async () => {
      await mkdir(dirname(file), { recursive: true });
      const take = async () => {
        try {
          await writeFile(file, String(process.pid), { flag: 'wx' });
          return true;
        } catch (e) {
          if (e.code !== 'EEXIST') {
            throw e;
          }
          return false;
        }
      };
      if (await take()) {
        return;
      }
      await owner();
      await rm(file, { force: true });
      if (await take()) {
        return;
      }
      await owner();
      throw busy();
    },
    release: () => rmSync(file, { force: true })
  });
};
