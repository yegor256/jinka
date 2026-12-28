// SPDX-FileCopyrightText: Copyright (c) 2026 Yegor Bugayenko
// SPDX-License-Identifier: MIT

import { mkdtemp, mkdir, writeFile, readdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout } from 'node:timers/promises';
import { randomUUID } from 'node:crypto';
import { assertThat, empty, equalTo, containsString, matchesPattern, not } from 'hamjest';
import { script } from './fixtures/script.js';

describe('jinka command', () => {
  it('archives all wishes and exits with code 130 on interrupt', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'jinka-'));
    const archive = await mkdtemp(join(tmpdir(), 'jinka-'));
    const jinka = spawn(
      process.execPath,
      ['bin/jinka.js', '--agent', await script(0).path(), '--threads', '2', '--slack', '0', '--archive', archive, '--logs', await mkdtemp(join(tmpdir(), 'jinka-')), '--memory', await mkdtemp(join(tmpdir(), 'jinka-')), '--temp', await mkdtemp(join(tmpdir(), 'jinka-')), '--interval', '50', '--pid', join(await mkdtemp(join(tmpdir(), 'jinka-')), 'pid.txt'), '--wishes', dir],
      { stdio: ['pipe', 'ignore', 'ignore'] }
    );
    const exited = once(jinka, 'exit');
    try {
      await Promise.all(['a', 'b', 'c'].map((n) => writeFile(join(dir, `${n}.md`), randomUUID())));
      const deadline = Date.now() + 18000;
      while ((await readdir(archive)).length < 3 && Date.now() < deadline && jinka.exitCode === null) {
        await setTimeout(50);
      }
      assertThat('wishes missing before interrupt', (await readdir(archive)).sort(), equalTo(['a.md', 'b.md', 'c.md']));
      jinka.stdin.write('\x03');
      const [code] = await Promise.race([
        exited,
        setTimeout(5000, [-1], { ref: false })
      ]);
      assertThat('jinka did not exit with code 130', code, equalTo(130));
    } finally {
      if (jinka.exitCode === null) {
        jinka.kill();
      }
    }
  }).timeout(30000);
  it('archives every late wish', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'jinka-'));
    const archive = await mkdtemp(join(tmpdir(), 'jinka-'));
    const jinka = spawn(
      process.execPath,
      ['bin/jinka.js', '--agent', await script(0).path(), '--threads', '2', '--slack', '0', '--archive', archive, '--logs', await mkdtemp(join(tmpdir(), 'jinka-')), '--memory', await mkdtemp(join(tmpdir(), 'jinka-')), '--temp', await mkdtemp(join(tmpdir(), 'jinka-')), '--interval', '50', '--pid', join(await mkdtemp(join(tmpdir(), 'jinka-')), 'pid.txt'), '--wishes', dir],
      { stdio: ['pipe', 'ignore', 'ignore'] }
    );
    await setTimeout(500);
    await Promise.all(['a', 'b', 'c'].map((n) => writeFile(join(dir, `${n}.md`), randomUUID())));
    const deadline = Date.now() + 8000;
    while ((await readdir(archive)).length < 3 && Date.now() < deadline) {
      await setTimeout(50);
    }
    jinka.stdin.write('\x03');
    await once(jinka, 'exit');
    assertThat('some late wishes were not archived', (await readdir(archive)).sort(), equalTo(['a.md', 'b.md', 'c.md']));
  });
  it('archives wishes into the home directory by default', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'jinka-'));
    const home = await mkdtemp(join(tmpdir(), 'jinka-'));
    const archive = join(home, '.jinka', 'archive');
    const jinka = spawn(
      process.execPath,
      ['bin/jinka.js', '--agent', await script(0).path(), '--interval', '50', '--pid', join(await mkdtemp(join(tmpdir(), 'jinka-')), 'pid.txt'), '--wishes', dir],
      { stdio: ['pipe', 'ignore', 'ignore'], env: { ...process.env, HOME: home, USERPROFILE: home } }
    );
    await setTimeout(500);
    await writeFile(join(dir, 'a.md'), randomUUID());
    const deadline = Date.now() + 8000;
    while ((await readdir(archive).catch(() => [])).length < 1 && Date.now() < deadline) {
      await setTimeout(50);
    }
    jinka.stdin.write('\x03');
    await once(jinka, 'exit');
    assertThat('the wish was not archived into the home directory', await readdir(archive).catch(() => []), equalTo(['a.md']));
  });
  it('reads wishes from the home directory by default', async () => {
    const home = await mkdtemp(join(tmpdir(), 'jinka-'));
    const dir = join(home, '.jinka', 'wishes');
    const archive = join(home, '.jinka', 'archive');
    await mkdir(dir, { recursive: true });
    const jinka = spawn(
      process.execPath,
      ['bin/jinka.js', '--agent', await script(0).path(), '--interval', '50'],
      { stdio: ['pipe', 'ignore', 'ignore'], env: { ...process.env, HOME: home, USERPROFILE: home } }
    );
    await setTimeout(500);
    await writeFile(join(dir, 'a.md'), randomUUID());
    const deadline = Date.now() + 8000;
    while ((await readdir(archive).catch(() => [])).length < 1 && Date.now() < deadline) {
      await setTimeout(50);
    }
    jinka.stdin.write('\x03');
    await once(jinka, 'exit');
    assertThat('the wish was not read from the home directory', await readdir(archive).catch(() => []), equalTo(['a.md']));
  });
  it('keeps all its directories inside the directory given in the home option', async () => {
    const home = await mkdtemp(join(tmpdir(), 'jinka-'));
    const dir = join(home, 'wishes');
    const archive = join(home, 'archive');
    await mkdir(dir, { recursive: true });
    const jinka = spawn(
      process.execPath,
      ['bin/jinka.js', '--agent', await script(0).path(), '--interval', '50', '--home', home],
      { stdio: ['pipe', 'ignore', 'ignore'] }
    );
    await setTimeout(500);
    await writeFile(join(dir, 'a.md'), randomUUID());
    const deadline = Date.now() + 8000;
    while ((await readdir(archive).catch(() => [])).length < 1 && Date.now() < deadline) {
      await setTimeout(50);
    }
    jinka.stdin.write('\x03');
    await once(jinka, 'exit');
    assertThat('not all directories were created inside the home', (await readdir(home)).filter((f) => ['archive', 'logs', 'protocols', 'wishes'].includes(f)).sort(), equalTo(['archive', 'logs', 'protocols', 'wishes']));
  });
  it('loads skills from the directory given in the skill option', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'jinka-'));
    const logs = await mkdtemp(join(tmpdir(), 'jinka-'));
    const archive = await mkdtemp(join(tmpdir(), 'jinka-'));
    const skill = await mkdtemp(join(tmpdir(), 'jinka-'));
    const jinka = spawn(
      process.execPath,
      ['bin/jinka.js', '--agent', await script(0).path(), '--skill', skill, '--archive', archive, '--logs', logs, '--memory', await mkdtemp(join(tmpdir(), 'jinka-')), '--temp', await mkdtemp(join(tmpdir(), 'jinka-')), '--interval', '50', '--pid', join(await mkdtemp(join(tmpdir(), 'jinka-')), 'pid.txt'), '--wishes', dir],
      { stdio: ['pipe', 'ignore', 'ignore'] }
    );
    await setTimeout(500);
    await writeFile(join(dir, 'a.md'), randomUUID());
    const deadline = Date.now() + 8000;
    while ((await readdir(archive)).length < 1 && Date.now() < deadline) {
      await setTimeout(50);
    }
    jinka.stdin.write('\x03');
    await once(jinka, 'exit');
    assertThat(
      'the agent did not load skills from the given directory',
      (await Promise.all((await readdir(logs)).map((f) => readFile(join(logs, f), 'utf8')))).join(''),
      containsString(JSON.stringify(`--plugin-dir ${skill}`).slice(1, -1))
    );
  });
  it('guesses the codex engine from the name of the agent', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'jinka-'));
    const logs = await mkdtemp(join(tmpdir(), 'jinka-'));
    const archive = await mkdtemp(join(tmpdir(), 'jinka-'));
    const jinka = spawn(
      process.execPath,
      ['bin/jinka.js', '--agent', await script(0, 0, [], 'codex').path(), '--archive', archive, '--logs', logs, '--memory', await mkdtemp(join(tmpdir(), 'jinka-')), '--temp', await mkdtemp(join(tmpdir(), 'jinka-')), '--interval', '50', '--pid', join(await mkdtemp(join(tmpdir(), 'jinka-')), 'pid.txt'), '--wishes', dir],
      { stdio: ['pipe', 'ignore', 'ignore'] }
    );
    await setTimeout(500);
    await writeFile(join(dir, 'a.md'), randomUUID());
    const deadline = Date.now() + 8000;
    while ((await readdir(archive)).length < 1 && Date.now() < deadline) {
      await setTimeout(50);
    }
    jinka.stdin.write('\x03');
    await once(jinka, 'exit');
    assertThat(
      'the codex engine was not guessed from the agent name',
      (await Promise.all((await readdir(logs)).map((f) => readFile(join(logs, f), 'utf8')))).join(''),
      containsString('exec --json')
    );
  });
  it('runs the codex engine when it is asked to', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'jinka-'));
    const logs = await mkdtemp(join(tmpdir(), 'jinka-'));
    const archive = await mkdtemp(join(tmpdir(), 'jinka-'));
    const jinka = spawn(
      process.execPath,
      ['bin/jinka.js', '--agent', await script(0).path(), '--engine', 'codex', '--archive', archive, '--logs', logs, '--memory', await mkdtemp(join(tmpdir(), 'jinka-')), '--temp', await mkdtemp(join(tmpdir(), 'jinka-')), '--interval', '50', '--pid', join(await mkdtemp(join(tmpdir(), 'jinka-')), 'pid.txt'), '--wishes', dir],
      { stdio: ['pipe', 'ignore', 'ignore'] }
    );
    await setTimeout(500);
    await writeFile(join(dir, 'a.md'), randomUUID());
    const deadline = Date.now() + 8000;
    while ((await readdir(archive)).length < 1 && Date.now() < deadline) {
      await setTimeout(50);
    }
    jinka.stdin.write('\x03');
    await once(jinka, 'exit');
    assertThat(
      'the codex engine did not run',
      (await Promise.all((await readdir(logs)).map((f) => readFile(join(logs, f), 'utf8')))).join(''),
      containsString('exec --json')
    );
  });
  it('runs a wish with the omp engine using the supplied agent executable', async () => {
    const home = await mkdtemp(join(tmpdir(), 'jinka-'));
    const wishes = join(home, 'wishes');
    await mkdir(wishes);
    await writeFile(join(wishes, 'review.md'), 'Review the latest change.');
    const run = spawnSync(process.execPath, [
      'bin/jinka.js', '--home', home, '--engine', 'omp', '--agent', await script(0).path(),
      '--model', 'test-model', '--effort', 'low', '--limit', '1', '--threads', '1', '--slack', '0', '--no-tui'
    ], { encoding: 'utf8', timeout: 5000 });
    assertThat(run.stderr, run.status, equalTo(0));
    const logs = join(home, 'logs');
    const [file] = await readdir(logs);
    const output = await readFile(join(logs, file), 'utf8');
    assertThat('agent did not receive the wish', output, containsString('Review the latest change.'));
    assertThat('agent was not started in omp JSON print mode', output, containsString('--print --mode json'));
    assertThat('model and thinking level did not reach omp', output, containsString('--model test-model --thinking low'));
  });
  it('refuses to start when the pid file already exists', async () => {
    const pid = join(await mkdtemp(join(tmpdir(), 'jinka-')), 'pid.txt');
    await writeFile(pid, randomUUID());
    assertThat(
      'jinka started while another one was running',
      spawnSync(process.execPath, ['bin/jinka.js', '--agent', await script(0).path(), '--pid', pid, '--wishes', await mkdtemp(join(tmpdir(), 'jinka-'))], { encoding: 'utf8', timeout: 5000 }).status,
      equalTo(1)
    );
  });
  it('starts over a stale pid file when forced', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'jinka-'));
    const pid = join(await mkdtemp(join(tmpdir(), 'jinka-')), 'pid.txt');
    await writeFile(join(dir, 'a.md'), randomUUID());
    await writeFile(pid, randomUUID());
    assertThat(
      'jinka did not start over a stale pid file',
      spawnSync(
        process.execPath,
        ['bin/jinka.js', '--force', '--agent', await script(0).path(), '--limit', '1', '--slack', '0', '--home', await mkdtemp(join(tmpdir(), 'jinka-')), '--interval', '50', '--pid', pid, '--wishes', dir],
        { encoding: 'utf8', timeout: 10000 }
      ).status,
      equalTo(0)
    );
  });
  it('deletes the pid file after an interrupt', async () => {
    const pid = join(await mkdtemp(join(tmpdir(), 'jinka-')), 'pid.txt');
    const jinka = spawn(
      process.execPath,
      ['bin/jinka.js', '--agent', await script(0).path(), '--archive', await mkdtemp(join(tmpdir(), 'jinka-')), '--logs', await mkdtemp(join(tmpdir(), 'jinka-')), '--memory', await mkdtemp(join(tmpdir(), 'jinka-')), '--temp', await mkdtemp(join(tmpdir(), 'jinka-')), '--interval', '50', '--pid', pid, '--wishes', await mkdtemp(join(tmpdir(), 'jinka-'))],
      { stdio: ['pipe', 'ignore', 'ignore'] }
    );
    await setTimeout(500);
    jinka.stdin.write('\x03');
    await Promise.race([once(jinka, 'exit'), setTimeout(5000)]);
    assertThat('pid file was not deleted', await readdir(dirname(pid)), equalTo(['pid.txt.lock']));
  });
  it('prints help with option descriptions', () => {
    assertThat(
      'help did not describe the threads option',
      spawnSync(process.execPath, ['bin/jinka.js', '--help'], { encoding: 'utf8', timeout: 5000 }).stdout,
      containsString('how many wishes run at once')
    );
  });
  it('runs six threads by default', () => {
    assertThat(
      'help did not show six threads by default',
      spawnSync(process.execPath, ['bin/jinka.js', '--help'], { encoding: 'utf8', timeout: 5000 }).stdout.replace(/\s+/g, ' '),
      containsString('while running (default: 6)')
    );
  });
  it('pauses permanent wishes for one minute by default', () => {
    assertThat(
      'help did not show a one minute default pause',
      spawnSync(process.execPath, ['bin/jinka.js', '--help'], { encoding: 'utf8', timeout: 5000 }).stdout.replace(/\s+/g, ' '),
      containsString('runs again (default: 60000)')
    );
  });
  it('rests five seconds between wishes by default', () => {
    assertThat(
      'help did not show a five second default slack',
      spawnSync(process.execPath, ['bin/jinka.js', '--help'], { encoding: 'utf8', timeout: 5000 }).stdout.replace(/\s+/g, ' '),
      containsString('next wish (default: 5)')
    );
  });
  it('offers an option that turns the terminal user interface off', () => {
    assertThat(
      'help did not describe the no-tui option',
      spawnSync(process.execPath, ['bin/jinka.js', '--help'], { encoding: 'utf8', timeout: 5000 }).stdout.replace(/\s+/g, ' '),
      containsString('--no-tui print only the protocol')
    );
  });
  it('prints options in alphabetical order', () => {
    assertThat(
      'help did not sort its options alphabetically',
      spawnSync(process.execPath, ['bin/jinka.js', '--help'], { encoding: 'utf8', timeout: 5000 }).stdout,
      matchesPattern(/--agent[^]*--archive[^]*--effort[^]*--engine[^]*--force[^]*--interval[^]*--limit[^]*--logs[^]*--memory[^]*--model[^]*--no-color[^]*--no-tui[^]*--pause[^]*--pid[^]*--skill[^]*--slack[^]*--temp[^]*--threads[^]*--throttle[^]*--wishes/)
    );
  });
  it('prints the version at the end of the help description', () => {
    assertThat(
      'help did not end its description with the version',
      spawnSync(process.execPath, ['bin/jinka.js', '--help'], { encoding: 'utf8', timeout: 5000 }).stdout,
      matchesPattern(/coding agents \(\d+\.\d+\.\d+\)\n/)
    );
  });
  it('prints the summary through a slow pipe after an interrupt', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'jinka-'));
    await writeFile(join(dir, 'a.md'), randomUUID());
    const reader = spawn(process.execPath, ['-e', 'setTimeout(() => process.stdin.pipe(process.stdout), 2000)'], { stdio: ['pipe', 'pipe', 'ignore'] });
    const chunks = [];
    reader.stdout.on('data', (c) => chunks.push(c));
    const jinka = spawn(
      process.execPath,
      ['bin/jinka.js', '--agent', await script(1, 0, Array.from({ length: 2000 }, () => JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: randomUUID().repeat(4) }] } }))).path(), '--threads', '1', '--archive', await mkdtemp(join(tmpdir(), 'jinka-')), '--logs', await mkdtemp(join(tmpdir(), 'jinka-')), '--memory', await mkdtemp(join(tmpdir(), 'jinka-')), '--temp', await mkdtemp(join(tmpdir(), 'jinka-')), '--interval', '50', '--pid', join(await mkdtemp(join(tmpdir(), 'jinka-')), 'pid.txt'), '--wishes', dir],
      { stdio: ['pipe', reader.stdin, 'ignore'] }
    );
    reader.stdin.destroy();
    await setTimeout(1500);
    jinka.stdin.write('\x03');
    await Promise.race([once(reader, 'close'), setTimeout(6000)]);
    assertThat('summary was lost in the pipe', Buffer.concat(chunks).toString(), containsString('\nwishes came true: 0\n'));
  });
  it('prints the command line of the agent at startup', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'jinka-'));
    await writeFile(join(dir, 'a.md'), randomUUID());
    const model = randomUUID();
    assertThat(
      'command line of the agent was not printed',
      spawnSync(
        process.execPath,
        ['bin/jinka.js', '--agent', await script(0).path(), '--model', model, '--limit', '1', '--archive', await mkdtemp(join(tmpdir(), 'jinka-')), '--logs', await mkdtemp(join(tmpdir(), 'jinka-')), '--memory', await mkdtemp(join(tmpdir(), 'jinka-')), '--temp', await mkdtemp(join(tmpdir(), 'jinka-')), '--interval', '50', '--pid', join(await mkdtemp(join(tmpdir(), 'jinka-')), 'pid.txt'), '--wishes', dir],
        { encoding: 'utf8', timeout: 10000 }
      ).stdout,
      matchesPattern(new RegExp(`every agent starts as: .+ --model ${model}\\n`))
    );
  });
  it('prints the answer of the agent at startup', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'jinka-'));
    await writeFile(join(dir, 'a.md'), randomUUID());
    assertThat(
      'answer of the agent was not printed',
      spawnSync(
        process.execPath,
        ['bin/jinka.js', '--agent', await script(0).path(), '--limit', '1', '--archive', await mkdtemp(join(tmpdir(), 'jinka-')), '--logs', await mkdtemp(join(tmpdir(), 'jinka-')), '--memory', await mkdtemp(join(tmpdir(), 'jinka-')), '--temp', await mkdtemp(join(tmpdir(), 'jinka-')), '--interval', '50', '--pid', join(await mkdtemp(join(tmpdir(), 'jinka-')), 'pid.txt'), '--wishes', dir],
        { encoding: 'utf8', timeout: 10000 }
      ).stdout,
      containsString('the agent says: Finished with code 0\n')
    );
  });
  it('paints nothing with the no-color option when tokens exceed one million', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'jinka-'));
    await writeFile(join(dir, 'a.md'), randomUUID());
    assertThat(
      'colors were printed despite the no-color option',
      spawnSync(
        process.execPath,
        ['bin/jinka.js', '--agent', await script(0, 0, [JSON.stringify({ type: 'assistant', message: { id: randomUUID(), usage: { input_tokens: 1_500_000 }, content: [] } })]).path(), '--no-color', '--limit', '1', '--archive', await mkdtemp(join(tmpdir(), 'jinka-')), '--logs', await mkdtemp(join(tmpdir(), 'jinka-')), '--memory', await mkdtemp(join(tmpdir(), 'jinka-')), '--temp', await mkdtemp(join(tmpdir(), 'jinka-')), '--interval', '50', '--pid', join(await mkdtemp(join(tmpdir(), 'jinka-')), 'pid.txt'), '--wishes', dir],
        { encoding: 'utf8', timeout: 10000 }
      ).stdout,
      not(containsString('\x1b['))
    );
  });
  it('leaves nothing in the temporary folder after a wish', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'jinka-'));
    const base = join(await mkdtemp(join(tmpdir(), 'jinka-')), randomUUID());
    await writeFile(join(dir, 'a.md'), randomUUID());
    spawnSync(
      process.execPath,
      ['bin/jinka.js', '--agent', await script(0).path(), '--limit', '1', '--archive', await mkdtemp(join(tmpdir(), 'jinka-')), '--logs', await mkdtemp(join(tmpdir(), 'jinka-')), '--memory', await mkdtemp(join(tmpdir(), 'jinka-')), '--temp', base, '--interval', '50', '--pid', join(await mkdtemp(join(tmpdir(), 'jinka-')), 'pid.txt'), '--wishes', dir],
      { encoding: 'utf8', timeout: 10000 }
    );
    assertThat('temporary folder was not emptied', await readdir(base), empty());
  });
  it('exits with code 1 when the agent fails at startup', async () => {
    assertThat(
      'jinka did not stop on a broken agent',
      spawnSync(
        process.execPath,
        ['bin/jinka.js', '--agent', await script(1).path(), '--archive', await mkdtemp(join(tmpdir(), 'jinka-')), '--logs', await mkdtemp(join(tmpdir(), 'jinka-')), '--memory', await mkdtemp(join(tmpdir(), 'jinka-')), '--temp', await mkdtemp(join(tmpdir(), 'jinka-')), '--interval', '50', '--pid', join(await mkdtemp(join(tmpdir(), 'jinka-')), 'pid.txt'), '--wishes', await mkdtemp(join(tmpdir(), 'jinka-'))],
        { encoding: 'utf8', timeout: 10000 }
      ).status,
      equalTo(1)
    );
  });
  it('prints the version', () => {
    assertThat(
      'version was not printed',
      spawnSync(process.execPath, ['bin/jinka.js', '--version'], { encoding: 'utf8', timeout: 5000 }).status,
      equalTo(0)
    );
  });
  it('rejects an unknown option without a stack trace', () => {
    assertThat(
      'unknown option produced a stack trace',
      spawnSync(process.execPath, ['bin/jinka.js', `--${randomUUID()}`], { encoding: 'utf8', timeout: 5000 }).stderr,
      not(containsString('    at '))
    );
  });
  it('rejects a non-integer number of threads', () => {
    assertThat(
      'non-integer threads were accepted',
      spawnSync(process.execPath, ['bin/jinka.js', '--threads', '2.5'], { encoding: 'utf8', timeout: 5000 }).status,
      equalTo(1)
    );
  });
  it('rejects more than sixteen threads', () => {
    assertThat(
      'too many threads were accepted',
      spawnSync(process.execPath, ['bin/jinka.js', '--threads', '17'], { encoding: 'utf8', timeout: 5000 }).status,
      equalTo(1)
    );
  });
});
