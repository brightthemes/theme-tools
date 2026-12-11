import { spawnSync } from 'child_process';
import { root } from './config.mjs';

// Keeps a local checkout up to date with its branch while others push to it (a teammate, a
// cloud session): fetches every `interval` seconds and, when there are new commits,
// fast-forwards and runs `npm run build`. Never merges, rebases or touches local changes:
// when a fast-forward isn't possible, it says so once and waits.
export function sync({ interval = 30, build = true } = {}) {
  const git = (...args) => {
    const { status, stdout, stderr, error } = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
    if (error) throw error;
    return { ok: status === 0, out: stdout.trim(), err: stderr.trim() };
  };
  const log = (message) => console.log(`[${new Date().toLocaleTimeString()}] ${message}`);

  const branch = git('rev-parse', '--abbrev-ref', 'HEAD');
  if (!branch.ok) throw new Error(`Not a git checkout: ${root}`);
  if (branch.out === 'HEAD') throw new Error('sync needs a branch checked out, not a detached HEAD');
  const name = branch.out;
  const remote = git('config', `branch.${name}.remote`).out || 'origin';
  const target = `refs/remotes/${remote}/${name}`;
  const seconds = Math.max(10, Number(interval) || 30);

  let waiting = '';
  const wait = (message) => {
    if (message !== waiting) log(message);
    waiting = message;
  };

  const step = () => {
    const fetch = git('fetch', '-q', '--no-tags', remote, name);
    if (!fetch.ok) return wait(`Fetch failed, trying again every ${seconds}s: ${fetch.err.split('\n')[0]}`);
    const ahead = Number(git('rev-list', '--count', `HEAD..${target}`).out);
    if (!ahead) return;
    const behind = Number(git('rev-list', '--count', `${target}..HEAD`).out);
    if (behind) return wait(`${name} has ${behind} local commit(s) that ${remote} doesn't: merge or push them, then sync goes on`);
    const merge = git('merge', '-q', '--ff-only', target);
    if (!merge.ok) return wait(`Can't fast-forward (local edits to the same files?): ${merge.err.split('\n')[0]}`);
    waiting = '';
    log(`Pulled ${ahead} commit(s), now at ${git('log', '-1', '--format=%h %s').out}`);
    if (!build) return;
    const { status } = spawnSync('npm', ['run', 'build', '--silent'], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] });
    log(status === 0 ? 'Built' : 'The build failed: see above');
  };

  log(`Syncing ${name} from ${remote} every ${seconds}s (Ctrl+C to stop)`);
  step();
  setInterval(step, seconds * 1000);
}
