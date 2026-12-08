// Proves the tag namespaces stay separate: every plugin resolves its own
// prefix, the older bare vX.Y.Z tags (kept for installs that follow them) never
// match a prefixed range, and a prefixed tag never matches the bare range.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'bb-plugins-tags-'));
const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim();
git('init', '-q');
git('config', 'user.email', 'test@example.com');
git('config', 'user.name', 'Test');
writeFileSync(join(dir, 'README.md'), 'fixture\n');
git('add', '.');
git('commit', '-q', '-m', 'fixture');
git('tag', 'v0.3.1');
// A credits release carries the prefixed tag and a bare copy on one later commit.
writeFileSync(join(dir, 'README.md'), 'fixture, credits 0.3.7\n');
git('commit', '-q', '-am', 'credits 0.3.7');
for (const tag of ['v0.3.7', 'copilot-session-credits/v0.3.7', 'home-hero/v0.1.0', 'composer-autocollapse/v0.1.0']) git('tag', tag);

assert.deepEqual(git('tag', '--list', 'v*').split('\n'), ['v0.3.1', 'v0.3.7'], 'the bare range sees only bare tags');
assert.deepEqual(git('tag', '--list', 'copilot-session-credits/v*').split('\n'), ['copilot-session-credits/v0.3.7'], 'credits resolve their own prefix');
assert.equal(git('describe', '--tags', '--match', 'copilot-session-credits/v*', '--abbrev=0'), 'copilot-session-credits/v0.3.7');
assert.equal(git('describe', '--tags', '--match', 'home-hero/v*', '--abbrev=0'), 'home-hero/v0.1.0');
assert.equal(git('describe', '--tags', '--match', 'composer-autocollapse/v*', '--abbrev=0'), 'composer-autocollapse/v0.1.0');
assert.equal(git('describe', '--tags', '--match', 'v*', '--abbrev=0'), 'v0.3.7', 'the bare range ignores prefixed tags');

console.log(JSON.stringify({ tags: git('tag', '--list').split('\n'), status: 'passed' }, null, 2));
