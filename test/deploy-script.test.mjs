// Runs tools/deploy-hostinger.sh against fake ssh/scp/curl to check how it rides out SSH outages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, chmod } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const script = resolve('tools/deploy-hostinger.sh');
const fakeSsh = `#!/usr/bin/env bash
log="$FAKE_DIR/ssh.log"; last="\${@: -1}"
for a in "$@"; do [[ "$a" == "-O" ]] && { echo "control-exit" >> "$log"; exit 0; }; done
echo "$last" >> "$log"
if [[ "$last" == "true" ]]; then
  n=$(( $(cat "$FAKE_DIR/probes" 2>/dev/null || echo 0) + 1 )); echo "$n" > "$FAKE_DIR/probes"
  (( n <= \${FAKE_PROBE_FAILURES:-0} )) && { echo "ssh: connect to host example.test port 65002: Connection timed out" >&2; exit 255; }
  exit 0
fi
[[ "$last" == *install.php* ]] && exit \${FAKE_INSTALL_STATUS:-0}
exit 0
`;
const fakeScp = '#!/usr/bin/env bash\necho "scp" >> "$FAKE_DIR/ssh.log"\n';
const fakeCurl = '#!/usr/bin/env bash\nwhile [[ $# -gt 0 ]]; do if [[ "$1" == "-o" ]]; then printf \'{"id":"x","csrf":"y","account":null}\' > "$2"; fi; shift; done\n';

async function run(extraEnv = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'mr-deploy-sh-')), bin = join(dir, 'bin');
  await mkdir(bin); await mkdir(join(dir, 'dist'));
  for (const [name, body] of [['ssh', fakeSsh], ['scp', fakeScp], ['curl', fakeCurl]]) { await writeFile(join(bin, name), body); await chmod(join(bin, name), 0o755); }
  await writeFile(join(dir, 'dist/m-rummy-release.tar.gz'), 'release');
  await writeFile(join(dir, 'key'), 'key'); await writeFile(join(dir, 'known'), 'host');
  const env = { PATH: `${bin}:${process.env.PATH}`, FAKE_DIR: dir, HOSTINGER_SSH_HOST: 'example.test', HOSTINGER_SSH_USER: 'u1',
    HOSTINGER_DEPLOY_PATH: '/home/u1/domains/m.example.test', HOSTINGER_APP_URL: 'https://m.example.test', HOSTINGER_SSH_KEY_FILE: join(dir, 'key'),
    HOSTINGER_KNOWN_HOSTS_FILE: join(dir, 'known'), GITHUB_SHA: 'a'.repeat(40), HOSTINGER_SSH_RETRY_DELAYS: '0 0 0', ...extraEnv };
  const out = spawnSync('bash', [script], { cwd: dir, env, encoding: 'utf8' });
  const log = (await readFile(join(dir, 'ssh.log'), 'utf8').catch(() => '')).trim().split('\n').filter(Boolean);
  return { status: out.status, stderr: out.stderr, stdout: out.stdout, log };
}

test('a few SSH timeouts delay the deployment instead of failing it', async () => {
  const r = await run({ FAKE_PROBE_FAILURES: '2' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.log.filter(l => l === 'true').length, 3, 'Two failed checks, then one that connects.');
  assert.equal((r.stderr.match(/not reachable yet/g) || []).length, 2);
  assert.equal(r.log.filter(l => l.includes('install.php')).length, 1, 'The installer runs exactly once.');
  assert.match(r.stdout, /smoke check passed/);
  assert.equal(r.log.at(-1), 'control-exit', 'The shared connection is closed at the end.');
});

test('an SSH outage that never ends changes nothing and says so', async () => {
  const r = await run({ FAKE_PROBE_FAILURES: '99' });
  assert.equal(r.status, 255);
  assert.equal(r.log.filter(l => l === 'true').length, 4, 'One check, then one per retry delay.');
  assert.deepEqual(r.log.filter(l => l !== 'true' && l !== 'control-exit'), [], 'No upload, extract or install was attempted.');
  assert.match(r.stderr, /Nothing was changed on the server/);
});

test('installer failures are reported, never retried', async () => {
  const r = await run({ FAKE_INSTALL_STATUS: '3' });
  assert.equal(r.status, 3);
  assert.equal(r.log.filter(l => l.includes('install.php')).length, 1);
});

test('retry delays are validated', async () => {
  const r = await run({ HOSTINGER_SSH_RETRY_DELAYS: 'soon' });
  assert.equal(r.status, 1); assert.match(r.stderr, /RETRY_DELAYS/);
});
