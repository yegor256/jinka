// SPDX-FileCopyrightText: Copyright (c) 2026 Yegor Bugayenko
// SPDX-License-Identifier: MIT

import { rmSync } from 'node:fs';
import fs from 'node:fs/promises';
import { dirname } from 'node:path';
import { tryLock } from 'fs-native-extensions';

export const semaphore = (file) => {
  const busy = () => new Error(`Another jinka is running, because the file ${file} already exists`);
  const recover = async () => {
    let text;
    try {
      text = await fs.readFile(file, 'utf8');
    } catch (e) {
      if (e.code === 'ENOENT') {
        return;
      }
      throw e;
    }
    const pid = Number(text.trim());
    if (!/^\d+$/.test(text.trim()) || pid <= 0 || pid > 0x7fffffff) {
      throw busy();
    }
    try {
      process.kill(pid, 0);
    } catch (e) {
      if (e.code === 'ESRCH') {
        await fs.unlink(file);
        return;
      }
      if (e.code !== 'EPERM') {
        throw e;
      }
    }
    throw busy();
  };
  const take = () => fs.writeFile(file, String(process.pid), { flag: 'wx' });
  return Object.freeze({
    acquire: async () => {
      await fs.mkdir(dirname(file), { recursive: true });
      const guard = await fs.open(`${file}.lock`, 'a+');
      try {
        if (!tryLock(guard.fd)) {
          throw busy();
        }
        try {
          await take();
        } catch (e) {
          if (e.code !== 'EEXIST') {
            throw e;
          }
          await recover();
          await take();
        }
      } finally {
        await guard.close();
      }
    },
    release: () => rmSync(file, { force: true })
  });
};
