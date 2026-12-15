// SPDX-FileCopyrightText: Copyright (c) 2026 Yegor Bugayenko
// SPDX-License-Identifier: MIT

export const omp = (agent, model, effort, plugin) => {
  const full = (args) => [
    '--print', '--mode', 'json', '--no-session', '--plugin-dir', plugin,
    ...args,
    ...(model === '' ? [] : ['--model', model]),
    ...(effort === '' ? [] : ['--thinking', effort])
  ];
  return Object.freeze({
    start: (args, signal, dir) => agent.start(full(args), signal, dir),
    command: (args) => agent.command(full(args)),
    lines: () => []
  });
};
