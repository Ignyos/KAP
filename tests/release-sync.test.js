const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const releaseScript = path.resolve(__dirname, '..', 'release.ps1');

function run(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, encoding: 'utf8' });
  assert.equal(result.status, 0, `${command}: ${result.stderr || result.stdout}`);
  return result.stdout.trim();
}

function createRepo(t, conflict = false, includeReleaseScript = false) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kap-release-sync-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const repo = path.join(dir, 'repo');
  const remote = path.join(dir, 'remote.git');
  fs.mkdirSync(repo);
  run('git', ['init', '--bare', remote], dir);
  run('git', ['init', '-b', 'main'], repo);
  run('git', ['config', 'user.name', 'Release Test'], repo);
  run('git', ['config', 'user.email', 'release-test@example.invalid'], repo);
  if (includeReleaseScript) {
    fs.mkdirSync(path.join(repo, 'docs'));
    fs.writeFileSync(path.join(repo, 'docs', 'index.html'), '<script src="main.js"></script>\n');
    fs.writeFileSync(path.join(repo, 'docs', 'whats-new.json'), '[]\n');
    fs.writeFileSync(path.join(repo, 'RELEASE_NOTES.md'), 'Release notes\n');
    fs.writeFileSync(path.join(repo, 'RELEASE_NOTES_STYLE.md'), 'Style\n');
    fs.copyFileSync(releaseScript, path.join(repo, 'release.ps1'));
    fs.copyFileSync(path.join(__dirname, '..', 'build.ps1'), path.join(repo, 'build.ps1'));
    fs.copyFileSync(path.join(__dirname, '..', 'whats-new-workflow.ps1'), path.join(repo, 'whats-new-workflow.ps1'));
    fs.copyFileSync(path.join(__dirname, '..', 'pm-task-moves.ps1'), path.join(repo, 'pm-task-moves.ps1'));
    for (const status of ['d_in-review', 'e_release-candidate', 'f_done']) {
      fs.mkdirSync(path.join(repo, 'PM', status), { recursive: true });
      fs.writeFileSync(path.join(repo, 'PM', status, '.gitkeep'), '');
    }
  }
  fs.writeFileSync(path.join(repo, 'shared.txt'), 'base\n');
  run('git', ['add', '.'], repo);
  run('git', ['commit', '-m', 'base'], repo);
  run('git', ['switch', '-c', 'dev'], repo);
  fs.writeFileSync(path.join(repo, conflict ? 'shared.txt' : 'dev.txt'), 'dev\n');
  run('git', ['add', '.'], repo);
  run('git', ['commit', '-m', 'dev change'], repo);
  run('git', ['switch', 'main'], repo);
  fs.writeFileSync(path.join(repo, conflict ? 'shared.txt' : 'release.txt'), 'release\n');
  run('git', ['add', '.'], repo);
  run('git', ['commit', '-m', 'release'], repo);
  run('git', ['remote', 'add', 'origin', remote], repo);
  run('git', ['push', 'origin', 'main', 'dev'], repo);
  return { repo, log: path.join(dir, 'gh.log') };
}

function sync({ repo, log }, { local = false, approve = true } = {}) {
  const quote = value => `'${value.replace(/'/g, "''")}'`;
  const script = `
$ErrorActionPreference = 'Stop'
$WhatIfMode = $false
$tokens = $null
$parseErrors = $null
$ast = [System.Management.Automation.Language.Parser]::ParseFile(${quote(releaseScript)}, [ref]$tokens, [ref]$parseErrors)
if ($parseErrors.Count) { throw $parseErrors[0] }
foreach ($name in @('Invoke-Git', 'Confirm-YesNo', 'Sync-ReleaseToDev')) {
  $definition = $ast.Find({ param($node) $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq $name }, $true)
  Invoke-Expression $definition.Extent.Text
}
function Read-Host { param($Prompt) Write-Host "APPROVAL_REQUESTED: $Prompt"; return ${quote(approve ? 'y' : 'n')} }
function gh {
  Add-Content -LiteralPath ${quote(log)} -Value ($args -join ' ')
  $global:LASTEXITCODE = 0
  if ($args[1] -eq 'create') { return 'https://example.invalid/pr/1' }
  if ($args[1] -eq 'view') { return 'MERGED' }
}
Sync-ReleaseToDev -TagName 'test-release' -LocalOnly:$${local ? 'true' : 'false'}
`;
  return spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-Command', script], {
    cwd: repo,
    encoding: 'utf8'
  });
}

test('approved NoPush sync merges locally and returns to main without invoking GitHub', t => {
  const fixture = createRepo(t);
  const result = sync(fixture, { local: true });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(run('git', ['branch', '--show-current'], fixture.repo), 'main');
  run('git', ['merge-base', '--is-ancestor', 'main', 'dev'], fixture.repo);
  assert.equal(fs.existsSync(fixture.log), false);
  assert.notEqual(run('git', ['rev-parse', 'dev'], fixture.repo), run('git', ['rev-parse', 'origin/dev'], fixture.repo));
});

test('conflicts stop before approval and leave branches unchanged', t => {
  const fixture = createRepo(t, true);
  const before = run('git', ['rev-parse', 'dev'], fixture.repo);
  const result = sync(fixture, { local: true });
  assert.notEqual(result.status, 0);
  assert.match(result.stdout + result.stderr, /conflicts/i);
  assert.doesNotMatch(result.stdout, /APPROVAL_REQUESTED/);
  assert.equal(run('git', ['rev-parse', 'dev'], fixture.repo), before);
  assert.equal(fs.existsSync(fixture.log), false);
});

test('declining a clean remote sync creates no PR', t => {
  const fixture = createRepo(t);
  const result = sync(fixture, { approve: false });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /APPROVAL_REQUESTED/);
  assert.equal(fs.existsSync(fixture.log), false);
});

test('approved remote sync creates and merges a PR with the checked main commit', t => {
  const fixture = createRepo(t);
  const main = run('git', ['rev-parse', 'main'], fixture.repo);
  const result = sync(fixture);
  assert.equal(result.status, 0, result.stderr);
  const calls = fs.readFileSync(fixture.log, 'utf8');
  assert.match(calls, /pr create --base dev --head main/);
  assert.match(calls, new RegExp(`pr merge https://example\\.invalid/pr/1 --merge --match-head-commit ${main}`));
  assert.match(calls, /pr view https:\/\/example\.invalid\/pr\/1/);
});

test('release -NoPush creates the release locally before syncing local dev', t => {
  const fixture = createRepo(t, false, true);
  const remoteMain = run('git', ['rev-parse', 'origin/main'], fixture.repo);
  const command = `
function Set-Clipboard { param($Value) }
function Read-Host { param($Prompt) if ($Prompt -match 'Merge main into local dev|Approve this notice file') { return 'y' }; return '' }
& .\\release.ps1 -NoPush
`;
  const result = spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-Command', command], {
    cwd: fixture.repo,
    encoding: 'utf8'
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.notEqual(run('git', ['rev-parse', 'main'], fixture.repo), remoteMain);
  assert.equal(run('git', ['rev-parse', 'origin/main'], fixture.repo), remoteMain);
  run('git', ['merge-base', '--is-ancestor', 'main', 'dev'], fixture.repo);
  assert.equal(run('git', ['branch', '--show-current'], fixture.repo), 'main');
  assert.ok(run('git', ['tag', '--list'], fixture.repo));
});

test('release uses candidate documents and warns about in-review work without moving tasks on NoPush', t => {
  const fixture = createRepo(t, false, true);
  const candidate = path.join(fixture.repo, 'PM', 'e_release-candidate', 'feature.one.md');
  const previous = path.join(fixture.repo, 'PM', 'f_done', 'feature.old.md');
  fs.writeFileSync(candidate, '# One\nProduction deployment date: Pending deployment\n');
  fs.writeFileSync(previous, '# Old\nProduction deployment date: 2025-01-01\n');
  fs.writeFileSync(path.join(fixture.repo, 'PM', 'd_in-review', 'feature.other.md'), '# Other\n');
  run('git', ['add', '--all'], fixture.repo);
  run('git', ['commit', '-m', 'add tasks'], fixture.repo);
  const command = `
function Set-Clipboard { param($Value) Set-Content -LiteralPath prompt.txt -Value $Value }
function Read-Host { param($Prompt) if ($Prompt -match 'Approve this notice file') { return 'y' }; return '' }
& .\\release.ps1 -NoPush
`;
  const result = spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-Command', command], { cwd: fixture.repo, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /In-review tasks are not marked as release candidates/);
  assert.match(result.stdout, /feature.other.md/);
  assert.doesNotMatch(result.stdout, /Has production deployment succeeded/);
  assert.doesNotMatch(result.stdout, /Delete the listed previous Done/);
  const prompt = fs.readFileSync(path.join(fixture.repo, 'prompt.txt'), 'utf8');
  assert.match(prompt, /PM\/e_release-candidate\/feature.one.md/);
  assert.match(prompt, /primary source/);
  assert.match(prompt, /release\/rel-.*\.txt/);
  assert.equal(fs.existsSync(candidate), true);
  assert.equal(fs.existsSync(previous), true);
});

test('after a pushed release and deployment confirmation, candidates move together with links and one date', t => {
  const fixture = createRepo(t, false, true);
  const candidateDir = path.join(fixture.repo, 'PM', 'e_release-candidate');
  fs.writeFileSync(path.join(candidateDir, 'feature.one.md'), '# One\nProduction deployment date: Pending deployment\n[Two](feature.two.md)\n');
  fs.writeFileSync(path.join(candidateDir, 'feature.two.md'), '# Two\nProduction deployment date: Pending deployment\n');
  fs.writeFileSync(path.join(fixture.repo, 'README.md'), '[One](PM/e_release-candidate/feature.one.md)\n');
  run('git', ['add', '--all'], fixture.repo);
  run('git', ['commit', '-m', 'add candidates'], fixture.repo);
  const command = `
function Set-Clipboard { param($Value) }
function Read-Host {
  param($Prompt)
  if ($Prompt -match 'Approve this notice file|Has production deployment succeeded') { return 'y' }
  if ($Prompt -match 'Date of successful') { return '2026-01-01' }
  return ''
}
& .\\release.ps1
`;
  const result = spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-Command', command], { cwd: fixture.repo, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  for (const name of ['feature.one.md', 'feature.two.md']) {
    assert.equal(fs.existsSync(path.join(candidateDir, name)), false);
    assert.match(fs.readFileSync(path.join(fixture.repo, 'PM', 'f_done', name), 'utf8'), /Production deployment date: 2026-01-01/);
  }
  assert.match(fs.readFileSync(path.join(fixture.repo, 'PM', 'f_done', 'feature.one.md'), 'utf8'), /\[Two\]\(feature.two.md\)/);
  assert.equal(fs.readFileSync(path.join(fixture.repo, 'README.md'), 'utf8'), '[One](PM/f_done/feature.one.md)\n');
  assert.match(run('git', ['status', '--porcelain'], fixture.repo), /feature.one.md/);
  assert.match(result.stdout, /remain staged and uncommitted/);
});

function cleanupReleaseFixture(t, candidateName = 'feature.new.md') {
  const fixture = createRepo(t, false, true);
  const candidate = path.join(fixture.repo, 'PM', 'e_release-candidate', candidateName);
  const previous = path.join(fixture.repo, 'PM', 'f_done', 'feature.old.md');
  fs.writeFileSync(candidate, '# New\nProduction deployment date: Pending deployment\n');
  fs.writeFileSync(previous, '# Old\nProduction deployment date: 2025-01-01\n');
  return { ...fixture, candidate, previous };
}

function runCleanupRelease(fixture, cleanupAnswer = "return ''") {
  const command = `
function Set-Clipboard { param($Value) }
function Read-Host {
  param($Prompt)
  if ($Prompt -match 'Delete the listed previous Done') { Write-Host "CLEANUP_PROMPT"; ${cleanupAnswer} }
  if ($Prompt -match 'Approve this notice file|Has production deployment succeeded') { return 'y' }
  if ($Prompt -match 'Date of successful') { return '2026-01-01' }
  return ''
}
& .\\release.ps1
`;
  return spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-Command', command], {
    cwd: fixture.repo, encoding: 'utf8'
  });
}

test('approved previous Done cleanup deletes only tracked tasks and stages the candidate move', t => {
  const fixture = cleanupReleaseFixture(t);
  const ignored = path.join(fixture.repo, 'PM', 'f_done', 'ignored.md');
  fs.writeFileSync(path.join(fixture.repo, '.gitignore'), 'PM/f_done/ignored.md\n');
  fs.writeFileSync(ignored, 'keep\n');
  run('git', ['add', '--all'], fixture.repo);
  run('git', ['commit', '-m', 'add tasks'], fixture.repo);
  const result = runCleanupRelease(fixture, "return 'y'");
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /CLEANUP_PROMPT/);
  assert.equal(fs.existsSync(fixture.previous), false);
  assert.equal(fs.existsSync(ignored), true);
  assert.equal(fs.existsSync(path.join(fixture.repo, 'PM', 'f_done', '.gitkeep')), true);
  assert.match(fs.readFileSync(path.join(fixture.repo, 'PM', 'f_done', 'feature.new.md'), 'utf8'), /2026-01-01/);
  const staged = run('git', ['diff', '--cached', '--name-status', '--no-renames'], fixture.repo);
  assert.match(staged, /D\s+PM\/f_done\/feature.old.md/);
  assert.match(staged, /A\s+PM\/f_done\/feature.new.md/);
});

test('declined previous Done cleanup preserves old tasks and still moves candidates', t => {
  const fixture = cleanupReleaseFixture(t);
  run('git', ['add', '--all'], fixture.repo);
  run('git', ['commit', '-m', 'add tasks'], fixture.repo);
  const result = runCleanupRelease(fixture);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /CLEANUP_PROMPT/);
  assert.equal(fs.existsSync(fixture.previous), true);
  assert.equal(fs.existsSync(path.join(fixture.repo, 'PM', 'f_done', 'feature.new.md')), true);
});

test('incoming relative Markdown links block previous Done cleanup but not candidate moves', t => {
  const fixture = cleanupReleaseFixture(t);
  fs.writeFileSync(path.join(fixture.repo, 'README.md'), '[Old](PM/f_done/feature.old.md#details)\n');
  fs.mkdirSync(path.join(fixture.repo, 'guide'));
  fs.writeFileSync(path.join(fixture.repo, 'guide', 'references.md'),
    '[reference]: <../PM/f_done/feature%2Eold.md>\n');
  run('git', ['add', '--all'], fixture.repo);
  run('git', ['commit', '-m', 'add tasks and references'], fixture.repo);
  const result = runCleanupRelease(fixture, "return 'y'");
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /incoming relative Markdown links/);
  assert.match(result.stdout, /README.md/);
  assert.match(result.stdout, /references.md/);
  assert.match(result.stdout, /CLEANUP_PROMPT/);
  assert.equal(fs.existsSync(fixture.previous), true);
  assert.equal(fs.existsSync(path.join(fixture.repo, 'PM', 'f_done', 'feature.new.md')), true);
});

test('a previous Done task without a deployment date is not deleted', t => {
  const fixture = cleanupReleaseFixture(t);
  fs.writeFileSync(fixture.previous, '# Old\nProduction deployment date: Pending deployment\n');
  run('git', ['add', '--all'], fixture.repo);
  run('git', ['commit', '-m', 'add tasks'], fixture.repo);
  const result = runCleanupRelease(fixture, "return 'y'");
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /need a valid production deployment date/);
  assert.equal(fs.existsSync(fixture.previous), true);
  assert.equal(fs.existsSync(path.join(fixture.repo, 'PM', 'f_done', 'feature.new.md')), true);
});

test('a candidate filename conflict stops before previous Done cleanup', t => {
  const fixture = cleanupReleaseFixture(t, 'feature.old.md');
  run('git', ['add', '--all'], fixture.repo);
  run('git', ['commit', '-m', 'add conflicting tasks'], fixture.repo);
  const result = runCleanupRelease(fixture, "return 'y'");
  assert.notEqual(result.status, 0);
  assert.match(result.stdout + result.stderr, /Destination already exists/);
  assert.doesNotMatch(result.stdout, /CLEANUP_PROMPT/);
  assert.equal(fs.existsSync(fixture.previous), true);
  assert.equal(fs.existsSync(fixture.candidate), true);
});

test('changes during previous Done cleanup approval stop before deleting or moving tasks', t => {
  const fixture = cleanupReleaseFixture(t);
  run('git', ['add', '--all'], fixture.repo);
  run('git', ['commit', '-m', 'add tasks'], fixture.repo);
  const result = runCleanupRelease(fixture,
    "Add-Content -LiteralPath 'PM\\f_done\\feature.old.md' -Value 'changed'; return 'y'");
  assert.notEqual(result.status, 0);
  assert.match(result.stdout + result.stderr, /changed during cleanup review/);
  assert.match(fs.readFileSync(fixture.previous, 'utf8'), /changed/);
  assert.equal(fs.existsSync(fixture.candidate), true);
});

function branchCleanup(fixture, branches, { approve = false, unverified = false, onApprove = '' } = {}) {
  const quote = value => `'${value.replace(/'/g, "''")}'`;
  const command = `
$ErrorActionPreference = 'Stop'
$WhatIfMode = $false
$tokens = $null
$parseErrors = $null
$ast = [System.Management.Automation.Language.Parser]::ParseFile(${quote(releaseScript)}, [ref]$tokens, [ref]$parseErrors)
if ($parseErrors.Count) { throw $parseErrors[0] }
foreach ($name in @('Invoke-Git', 'Confirm-YesNo', 'Invoke-PreviousDoneBranchCleanup')) {
  $definition = $ast.Find({ param($node) $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq $name }, $true)
  Invoke-Expression $definition.Extent.Text
}
function Read-Host {
  param($Prompt)
  if ($Prompt -match 'Also delete these unverified') { return '${unverified ? 'y' : 'n'}' }
  if ($Prompt -match 'Delete the listed eligible') { ${onApprove}; return '${approve ? 'y' : 'n'}' }
  throw "Unexpected prompt: $Prompt"
}
$head = & git rev-parse 'main^{commit}'
Invoke-PreviousDoneBranchCleanup -Branches @(${branches.map(quote).join(',')}) -TaskCommit $head -ReleaseHead $head
`;
  return spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-Command', command], {
    cwd: fixture.repo, encoding: 'utf8'
  });
}

function syncedBranchFixture(t) {
  const fixture = createRepo(t, false, true);
  fs.writeFileSync(path.join(fixture.repo, 'PM', 'd_in-review', 'active.md'),
    '# Active\nWorking branch: feature/active\nProduction deployment date: Pending deployment\n');
  run('git', ['add', '--all'], fixture.repo);
  run('git', ['commit', '-m', 'add active task'], fixture.repo);
  run('git', ['push', 'origin', 'main'], fixture.repo);
  run('git', ['switch', 'dev'], fixture.repo);
  run('git', ['merge', '--no-edit', 'main'], fixture.repo);
  run('git', ['push', 'origin', 'dev'], fixture.repo);
  run('git', ['switch', 'main'], fixture.repo);
  run('git', ['branch', 'feature/included'], fixture.repo);
  run('git', ['branch', 'feature/active'], fixture.repo);
  run('git', ['switch', '-c', 'feature/unverified'], fixture.repo);
  fs.writeFileSync(path.join(fixture.repo, 'unreleased.txt'), 'unreleased\n');
  run('git', ['add', 'unreleased.txt'], fixture.repo);
  run('git', ['commit', '-m', 'unreleased work'], fixture.repo);
  run('git', ['switch', 'main'], fixture.repo);
  run('git', ['push', 'origin', 'feature/included', 'feature/active', 'feature/unverified'], fixture.repo);
  return fixture;
}

test('Done branch cleanup deletes approved included copies but protects active and unverified branches', t => {
  const fixture = syncedBranchFixture(t);
  const result = branchCleanup(fixture, ['feature/included', 'feature/active', 'feature/unverified'], { approve: true });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /another task on main or origin\/dev still references it/);
  assert.match(result.stdout, /may contain unpublished work/);
  assert.equal(run('git', ['branch', '--list', 'feature/included'], fixture.repo), '');
  assert.equal(run('git', ['ls-remote', '--heads', 'origin', 'feature/included'], fixture.repo), '');
  for (const branch of ['feature/active', 'feature/unverified']) {
    assert.ok(run('git', ['branch', '--list', branch], fixture.repo));
    assert.ok(run('git', ['ls-remote', '--heads', 'origin', branch], fixture.repo));
  }
});

test('Done branch cleanup protects branches referenced by tasks with non-ASCII paths', t => {
  const fixture = syncedBranchFixture(t);
  const folder = path.join(fixture.repo, 'PM', 'd_in-review');
  run('git', ['mv', path.join(folder, 'active.md'), path.join(folder, 'café.md')], fixture.repo);
  run('git', ['commit', '-m', 'rename active task'], fixture.repo);
  run('git', ['push', 'origin', 'main'], fixture.repo);
  run('git', ['switch', 'dev'], fixture.repo);
  run('git', ['merge', '--no-edit', 'main'], fixture.repo);
  run('git', ['push', 'origin', 'dev'], fixture.repo);
  run('git', ['switch', 'main'], fixture.repo);
  const result = branchCleanup(fixture, ['feature/active'], { approve: true });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /another task on main or origin\/dev still references it/);
  assert.ok(run('git', ['branch', '--list', 'feature/active'], fixture.repo));
  assert.ok(run('git', ['ls-remote', '--heads', 'origin', 'feature/active'], fixture.repo));
});

test('Done branch cleanup requires separate approval before deleting unverified copies', t => {
  const fixture = syncedBranchFixture(t);
  const result = branchCleanup(fixture, ['feature/unverified'], { approve: true, unverified: true });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.equal(run('git', ['branch', '--list', 'feature/unverified'], fixture.repo), '');
  assert.equal(run('git', ['ls-remote', '--heads', 'origin', 'feature/unverified'], fixture.repo), '');
});

test('Done branch cleanup does nothing without approval or before task changes reach dev', t => {
  const fixture = syncedBranchFixture(t);
  let result = branchCleanup(fixture, ['feature/included']);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.ok(run('git', ['branch', '--list', 'feature/included'], fixture.repo));
  fs.writeFileSync(path.join(fixture.repo, 'new-main.txt'), 'new main\n');
  run('git', ['add', 'new-main.txt'], fixture.repo);
  run('git', ['commit', '-m', 'unsynced task change'], fixture.repo);
  run('git', ['push', 'origin', 'main'], fixture.repo);
  result = branchCleanup(fixture, ['feature/included'], { approve: true });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /not synced to origin\/dev/);
  assert.ok(run('git', ['branch', '--list', 'feature/included'], fixture.repo));
  assert.ok(run('git', ['ls-remote', '--heads', 'origin', 'feature/included'], fixture.repo));
});

test('Done branch cleanup stops if origin/main changes during approval', t => {
  const fixture = syncedBranchFixture(t);
  run('git', ['switch', '-c', 'new-main'], fixture.repo);
  fs.writeFileSync(path.join(fixture.repo, 'new-main.txt'), 'new main\n');
  run('git', ['add', 'new-main.txt'], fixture.repo);
  run('git', ['commit', '-m', 'new main work'], fixture.repo);
  run('git', ['switch', 'main'], fixture.repo);
  const result = branchCleanup(fixture, ['feature/included'], {
    approve: true,
    onApprove: "& git push origin refs/heads/new-main:refs/heads/main"
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stdout + result.stderr, /origin branches changed during branch cleanup approval/);
  assert.ok(run('git', ['branch', '--list', 'feature/included'], fixture.repo));
  assert.ok(run('git', ['ls-remote', '--heads', 'origin', 'feature/included'], fixture.repo));
});

test('Done branch cleanup stops if a local branch changes during approval', t => {
  const fixture = syncedBranchFixture(t);
  const result = branchCleanup(fixture, ['feature/included'], {
    approve: true,
    onApprove: "& git branch -f feature/included feature/unverified"
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stdout + result.stderr, /Local branch 'feature\/included' changed/);
  assert.equal(run('git', ['rev-parse', 'feature/included'], fixture.repo),
    run('git', ['rev-parse', 'feature/unverified'], fixture.repo));
  assert.ok(run('git', ['ls-remote', '--heads', 'origin', 'feature/included'], fixture.repo));
});

test('Done branch cleanup refuses to delete an origin branch changed during approval', t => {
  const fixture = syncedBranchFixture(t);
  const result = branchCleanup(fixture, ['feature/included'], {
    approve: true,
    onApprove: "& git push --force origin refs/heads/feature/unverified:refs/heads/feature/included"
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stdout + result.stderr, /some branch copies may already have been deleted/);
  assert.match(run('git', ['ls-remote', '--heads', 'origin', 'feature/included'], fixture.repo),
    new RegExp('^' + run('git', ['rev-parse', 'feature/unverified'], fixture.repo)));
});

test('a released Done task offers its branch copies after task cleanup is pushed and synced', t => {
  const fixture = cleanupReleaseFixture(t);
  fs.writeFileSync(fixture.previous, '# Old\nWorking branch: feature/old\nProduction deployment date: 2025-01-01\n');
  fs.writeFileSync(fixture.candidate, '# New\nWorking branch: feature/new\nProduction deployment date: Pending deployment\n');
  run('git', ['add', '--all'], fixture.repo);
  run('git', ['commit', '-m', 'add tasks'], fixture.repo);
  run('git', ['branch', 'feature/old'], fixture.repo);
  run('git', ['push', 'origin', 'feature/old'], fixture.repo);
  const worktree = path.join(path.dirname(fixture.repo), 'dev-worktree');
  run('git', ['worktree', 'add', worktree, 'dev'], fixture.repo);
  const quotedWorktree = worktree.replace(/'/g, "''");
  const command = `
function Set-Clipboard { param($Value) }
$global:syncPrompts = 0
function Read-Host {
  param($Prompt)
  if ($Prompt -match 'Create and merge a main-to-dev PR') {
    $global:syncPrompts++
    if ($global:syncPrompts -eq 1) { return 'n' }
    return 'y'
  }
  if ($Prompt -match 'Approve this notice file|Has production deployment succeeded|Delete the listed previous Done|Commit these post-release|Push the post-release|Delete the listed eligible') { return 'y' }
  if ($Prompt -match 'Date of successful') { return '2026-01-01' }
  return ''
}
function gh {
  $global:LASTEXITCODE = 0
  if ($args[1] -eq 'create') { return 'https://example.invalid/pr/1' }
  if ($args[1] -eq 'merge') {
    & git -C '${quotedWorktree}' merge --no-edit origin/main | Out-Host
    if ($LASTEXITCODE -ne 0) { throw 'Test merge failed' }
    & git -C '${quotedWorktree}' push origin dev | Out-Host
    if ($LASTEXITCODE -ne 0) { throw 'Test push failed' }
  }
  if ($args[1] -eq 'view') { return 'MERGED' }
}
& .\\release.ps1
`;
  const result = spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-Command', command], {
    cwd: fixture.repo, encoding: 'utf8'
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /Working branches associated with deleted Done tasks/);
  assert.equal(run('git', ['branch', '--list', 'feature/old'], fixture.repo), '');
  assert.equal(run('git', ['ls-remote', '--heads', 'origin', 'feature/old'], fixture.repo), '');
  assert.equal(fs.existsSync(fixture.previous), false);
  assert.equal(fs.existsSync(path.join(fixture.repo, 'PM', 'f_done', 'feature.new.md')), true);
});

test('approved post-release task commit is pushed and synced without moving the release tag', t => {
  const fixture = createRepo(t, false, true);
  const candidate = path.join(fixture.repo, 'PM', 'e_release-candidate', 'feature.one.md');
  fs.writeFileSync(candidate, '# One\nProduction deployment date: Pending deployment\n');
  fs.writeFileSync(path.join(fixture.repo, 'README.md'), '[One](PM/e_release-candidate/feature.one.md)\n');
  run('git', ['add', '--all'], fixture.repo);
  run('git', ['commit', '-m', 'add candidate'], fixture.repo);
  const worktree = path.join(path.dirname(fixture.repo), 'dev-worktree');
  run('git', ['worktree', 'add', worktree, 'dev'], fixture.repo);
  const quotedWorktree = worktree.replace(/'/g, "''");
  const command = `
function Set-Clipboard { param($Value) }
$global:syncPrompts = 0
function Read-Host {
  param($Prompt)
  if ($Prompt -match 'Create and merge a main-to-dev PR') {
    $global:syncPrompts++
    if ($global:syncPrompts -eq 1) { return 'n' }
    return 'y'
  }
  if ($Prompt -match 'Approve this notice file|Has production deployment succeeded|Commit these post-release|Push the post-release') { return 'y' }
  if ($Prompt -match 'Date of successful') { return '2026-01-01' }
  return ''
}
function gh {
  $global:LASTEXITCODE = 0
  if ($args[1] -eq 'create') { return 'https://example.invalid/pr/1' }
  if ($args[1] -eq 'merge') {
    & git -C '${quotedWorktree}' merge --no-edit origin/main | Out-Host
    if ($LASTEXITCODE -ne 0) { throw 'Test merge failed' }
    & git -C '${quotedWorktree}' push origin dev | Out-Host
    if ($LASTEXITCODE -ne 0) { throw 'Test push failed' }
  }
  if ($args[1] -eq 'view') { return 'MERGED' }
}
& .\\release.ps1
`;
  const result = spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-Command', command], { cwd: fixture.repo, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const tag = run('git', ['tag', '--list'], fixture.repo);
  const releaseCommit = run('git', ['rev-parse', `${tag}^{commit}`], fixture.repo);
  assert.equal(run('git', ['rev-parse', 'main^'], fixture.repo), releaseCommit);
  assert.equal(run('git', ['rev-parse', 'origin/main'], fixture.repo), run('git', ['rev-parse', 'main'], fixture.repo));
  run('git', ['merge-base', '--is-ancestor', 'main', 'origin/dev'], fixture.repo);
  assert.equal(run('git', ['status', '--porcelain'], fixture.repo), '');
  assert.match(fs.readFileSync(path.join(fixture.repo, 'PM', 'f_done', 'feature.one.md'), 'utf8'), /Production deployment date: 2026-01-01/);
  assert.equal(fs.readFileSync(path.join(fixture.repo, 'README.md'), 'utf8'), '[One](PM/f_done/feature.one.md)\n');
});

test('declining the post-release push leaves a local commit and reports the follow-up', t => {
  const fixture = createRepo(t, false, true);
  fs.writeFileSync(path.join(fixture.repo, 'PM', 'e_release-candidate', 'feature.one.md'), '# One\nProduction deployment date: Pending deployment\n');
  run('git', ['add', '--all'], fixture.repo);
  run('git', ['commit', '-m', 'add candidate'], fixture.repo);
  const command = `
function Set-Clipboard { param($Value) }
function Read-Host {
  param($Prompt)
  if ($Prompt -match 'Approve this notice file|Has production deployment succeeded|Commit these post-release') { return 'y' }
  if ($Prompt -match 'Date of successful') { return '2026-01-01' }
  return ''
}
& .\\release.ps1
`;
  const result = spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-Command', command], { cwd: fixture.repo, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /post-release task commit remains local/i);
  assert.equal(run('git', ['rev-parse', 'main^'], fixture.repo), run('git', ['rev-parse', 'origin/main'], fixture.repo));
  assert.equal(run('git', ['status', '--porcelain'], fixture.repo), '');
});

test('post-release review rejects changes made while approval is pending', t => {
  const fixture = createRepo(t, false, true);
  fs.writeFileSync(path.join(fixture.repo, 'PM', 'e_release-candidate', 'feature.one.md'), '# One\nProduction deployment date: Pending deployment\n');
  run('git', ['add', '--all'], fixture.repo);
  run('git', ['commit', '-m', 'add candidate'], fixture.repo);
  const command = `
function Set-Clipboard { param($Value) }
function Read-Host {
  param($Prompt)
  if ($Prompt -match 'Commit these post-release') {
    Add-Content -LiteralPath 'PM\\f_done\\feature.one.md' -Value 'unreviewed'
    return 'y'
  }
  if ($Prompt -match 'Approve this notice file|Has production deployment succeeded') { return 'y' }
  if ($Prompt -match 'Date of successful') { return '2026-01-01' }
  return ''
}
& .\\release.ps1
`;
  const result = spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-Command', command], { cwd: fixture.repo, encoding: 'utf8' });
  assert.notEqual(result.status, 0);
  assert.match(result.stdout + result.stderr, /Repository changed during post-release task review/);
  assert.equal(run('git', ['rev-parse', 'main'], fixture.repo), run('git', ['rev-parse', 'origin/main'], fixture.repo));
  assert.match(fs.readFileSync(path.join(fixture.repo, 'PM', 'f_done', 'feature.one.md'), 'utf8'), /unreviewed/);
});

test('a failed post-release sync reports that the task commit was pushed', t => {
  const fixture = createRepo(t, false, true);
  fs.writeFileSync(path.join(fixture.repo, 'PM', 'e_release-candidate', 'feature.one.md'), '# One\nProduction deployment date: Pending deployment\n');
  run('git', ['add', '--all'], fixture.repo);
  run('git', ['commit', '-m', 'add candidate'], fixture.repo);
  const command = `
function Set-Clipboard { param($Value) }
$global:syncPrompts = 0
function Read-Host {
  param($Prompt)
  if ($Prompt -match 'Create and merge a main-to-dev PR') {
    $global:syncPrompts++
    if ($global:syncPrompts -eq 1) { return 'n' }
    return 'y'
  }
  if ($Prompt -match 'Approve this notice file|Has production deployment succeeded|Commit these post-release|Push the post-release') { return 'y' }
  if ($Prompt -match 'Date of successful') { return '2026-01-01' }
  return ''
}
function gh { $global:LASTEXITCODE = 1; return 'simulated PR failure' }
& .\\release.ps1
`;
  const result = spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-Command', command], { cwd: fixture.repo, encoding: 'utf8' });
  assert.notEqual(result.status, 0);
  assert.match(result.stdout + result.stderr, /pushed to main but were not confirmed synced to dev/i);
  assert.equal(run('git', ['rev-parse', 'main'], fixture.repo), run('git', ['rev-parse', 'origin/main'], fixture.repo));
  assert.equal(run('git', ['status', '--porcelain'], fixture.repo), '');
});

test('declining deployment confirmation leaves candidates in place', t => {
  const fixture = createRepo(t, false, true);
  const candidate = path.join(fixture.repo, 'PM', 'e_release-candidate', 'feature.one.md');
  fs.writeFileSync(candidate, '# One\nProduction deployment date: Pending deployment\n');
  run('git', ['add', '--all'], fixture.repo);
  run('git', ['commit', '-m', 'add candidate'], fixture.repo);
  const command = `
function Set-Clipboard { param($Value) }
function Read-Host { param($Prompt) Write-Host $Prompt; if ($Prompt -match 'Approve this notice file') { return 'y' }; return '' }
& .\\release.ps1
`;
  const result = spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-Command', command], { cwd: fixture.repo, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /Has production deployment succeeded/);
  assert.equal(fs.existsSync(candidate), true);
  assert.equal(fs.existsSync(path.join(fixture.repo, 'PM', 'f_done', 'feature.one.md')), false);
});

test('a candidate changed during release notes stops before committing', t => {
  const fixture = createRepo(t, false, true);
  const candidate = path.join(fixture.repo, 'PM', 'e_release-candidate', 'feature.one.md');
  fs.writeFileSync(candidate, '# One\nProduction deployment date: Pending deployment\n');
  run('git', ['add', '--all'], fixture.repo);
  run('git', ['commit', '-m', 'add candidate'], fixture.repo);
  const before = run('git', ['rev-parse', 'HEAD'], fixture.repo);
  const command = `
function Set-Clipboard { param($Value) }
function Read-Host {
  param($Prompt)
  if ($Prompt -match 'release notes are ready') { Add-Content -LiteralPath 'PM\\e_release-candidate\\feature.one.md' -Value 'changed' }
  return ''
}
& .\\release.ps1 -NoPush
`;
  const result = spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-Command', command], { cwd: fixture.repo, encoding: 'utf8' });
  assert.notEqual(result.status, 0);
  assert.match(result.stdout + result.stderr, /Release candidate tasks changed during release-note preparation/);
  assert.equal(run('git', ['rev-parse', 'HEAD'], fixture.repo), before);
  assert.equal(run('git', ['tag', '--list'], fixture.repo), '');
});

test('bulk move preflights all destinations before changing any task', t => {
  const fixture = createRepo(t, false, true);
  const candidateDir = path.join(fixture.repo, 'PM', 'e_release-candidate');
  for (const name of ['feature.one.md', 'feature.two.md']) {
    fs.writeFileSync(path.join(candidateDir, name), '# Task\nProduction deployment date: Pending deployment\n');
  }
  fs.writeFileSync(path.join(fixture.repo, 'PM', 'f_done', 'feature.two.md'), 'existing\n');
  const command = `
. .\\pm-task-moves.ps1
Move-PMTaskDocuments -RootPath (Get-Location).Path -Paths @((Resolve-Path 'PM\\e_release-candidate\\feature.one.md').Path, (Resolve-Path 'PM\\e_release-candidate\\feature.two.md').Path) -DestinationFolder 'f_done' -DeploymentDate '2026-01-01'
`;
  const result = spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-Command', command], { cwd: fixture.repo, encoding: 'utf8' });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Destination already exists/);
  assert.match(fs.readFileSync(path.join(candidateDir, 'feature.one.md'), 'utf8'), /Pending deployment/);
  assert.equal(fs.readFileSync(path.join(fixture.repo, 'PM', 'f_done', 'feature.two.md'), 'utf8'), 'existing\n');
});

test('release WhatIf previews the sync without changing the repository', t => {
  const fixture = createRepo(t, false, true);
  const main = run('git', ['rev-parse', 'main'], fixture.repo);
  const dev = run('git', ['rev-parse', 'dev'], fixture.repo);
  const command = `
function Read-Host { param($Prompt) return '' }
& .\\release.ps1 -WhatIfMode
`;
  const result = spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-Command', command], {
    cwd: fixture.repo,
    encoding: 'utf8'
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /Would check main-to-dev sync conflicts/);
  assert.equal(run('git', ['rev-parse', 'main'], fixture.repo), main);
  assert.equal(run('git', ['rev-parse', 'dev'], fixture.repo), dev);
  assert.equal(run('git', ['status', '--porcelain'], fixture.repo), '');
  assert.equal(run('git', ['tag', '--list'], fixture.repo), '');
  assert.equal(fs.existsSync(path.join(fixture.repo, 'release')), false);
});

test('declining notice review stops before committing or tagging', t => {
  const fixture = createRepo(t, false, true);
  const head = run('git', ['rev-parse', 'HEAD'], fixture.repo);
  const command = `
function Set-Clipboard { param($Value) }
function Read-Host { param($Prompt) if ($Prompt -match 'Approve this notice file') { return 'n' }; return '' }
& .\\release.ps1 -NoPush
`;
  const result = spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-Command', command], {
    cwd: fixture.repo,
    encoding: 'utf8'
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stdout + result.stderr, /Release cancelled during notice review/);
  assert.equal(run('git', ['rev-parse', 'HEAD'], fixture.repo), head);
  assert.equal(run('git', ['tag', '--list'], fixture.repo), '');
});

test('notice validation warnings allow a release commit before stopping publication', t => {
  const fixture = createRepo(t, false, true);
  fs.writeFileSync(path.join(fixture.repo, 'docs', 'whats-new.json'), '{invalid');
  run('git', ['add', '--all'], fixture.repo);
  run('git', ['commit', '-m', 'invalid notice'], fixture.repo);
  const before = run('git', ['rev-parse', 'HEAD'], fixture.repo);
  const command = `
function Set-Clipboard { param($Value) }
function Read-Host { param($Prompt) if ($Prompt -match 'Approve this notice file') { return 'y' }; return '' }
& .\\release.ps1 -NoPush
`;
  const result = spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-Command', command], {
    cwd: fixture.repo,
    encoding: 'utf8'
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /Notice JSON cannot be parsed/);
  assert.match(result.stdout, /Release stopped after the commit/);
  assert.notEqual(run('git', ['rev-parse', 'HEAD'], fixture.repo), before);
  assert.equal(run('git', ['tag', '--list'], fixture.repo), '');
});

test('notice review warns for unsupported types, invalid dates, and duplicate IDs', () => {
  const helper = path.resolve(__dirname, '..', 'whats-new-workflow.ps1').replace(/'/g, "''");
  const command = `
. '${helper}'
$review = Get-WhatsNewTextReview -Text '[{"id":"20260101000000","type":["new-feature"],"title":"x","message":"y"},{"id":"20260101000000","type":"new-feature","title":"x","message":"y"},{"id":"20260230000000","type":"new-feature","title":"x","message":"y"}]'
$review.Warnings
`;
  const result = spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-Command', command], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Unsupported notice type/);
  assert.match(result.stdout, /Duplicate notice ID/);
  assert.match(result.stdout, /Invalid notice ID/);
});

test('notice review rejects non-JSON syntax but preserves date-like text', () => {
  const helper = path.resolve(__dirname, '..', 'whats-new-workflow.ps1').replace(/'/g, "''");
  const command = `
. '${helper}'
$invalid = Get-WhatsNewTextReview -Text '[1,]'
$valid = Get-WhatsNewTextReview -Text '[{"id":"20260101000000","type":"new-feature","title":"2026-01-01T00:00:00Z","message":"2026-01-01T00:00:00Z"}]'
$invalid.Warnings
if ($valid.Warnings.Count) { throw ($valid.Warnings -join '; ') }
`;
  const result = spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-Command', command], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Notice JSON cannot be parsed/);
});
