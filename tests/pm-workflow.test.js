const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kap-pm-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'PM'));
  for (const status of ['a_backlog', 'b_planned', 'c_in-progress', 'd_in-review', 'e_release-candidate', 'f_done']) {
    fs.mkdirSync(path.join(root, 'PM', status));
  }
  fs.copyFileSync(path.join(__dirname, '..', 'PM', 'README.md'), path.join(root, 'PM', 'README.md'));
  fs.copyFileSync(path.join(__dirname, '..', 'pm-workflow.ps1'), path.join(root, 'pm-workflow.ps1'));
  fs.copyFileSync(path.join(__dirname, '..', 'pm-task-moves.ps1'), path.join(root, 'pm-task-moves.ps1'));
  fs.copyFileSync(path.join(__dirname, '..', 'whats-new-workflow.ps1'), path.join(root, 'whats-new-workflow.ps1'));
  fs.mkdirSync(path.join(root, 'docs'));
  fs.writeFileSync(path.join(root, 'docs', 'whats-new.json'), '[]\n');
  const task = path.join(root, 'PM', 'c_in-progress', 'feature.test.md');
  fs.writeFileSync(task, '# Test\n\nWorking branch: feature/test\nProduction deployment date: Pending deployment\n');
  fs.writeFileSync(path.join(root, 'README.md'), '[Task](PM/c_in-progress/feature.test.md#purpose)\n');
  for (const script of ['clean.ps1', 'dev-publish.ps1', 'release.ps1']) {
    fs.writeFileSync(path.join(root, script), "param([string]$RequiredBranch, [switch]$NoPush)\nSet-Content invoked.txt \"$RequiredBranch $NoPush\"\n$global:LASTEXITCODE = 0\n");
  }
  return { root, task };
}

function invoke(f, inputs, branch = 'feature/test', suggested = false) {
  const quote = s => `'${s.replace(/'/g, "''")}'`;
  const command = `
$ErrorActionPreference = 'Stop'
$global:answers = [Collections.Generic.Queue[string]]::new()
${inputs.map(s => `$global:answers.Enqueue(${quote(s)})`).join('\n')}
function Read-Host {
  param($Prompt)
  Write-Host $Prompt
  if (${suggested ? '$false' : '$true'} -and $Prompt -eq 'Choose Y, N, or O') { return 'o' }
  if (-not $global:answers.Count) { throw "Unexpected prompt: $Prompt" }
  $global:answers.Dequeue()
}
function git {
  $global:LASTEXITCODE = 0
  if ($args[0] -eq 'branch') { return ${quote(branch)} }
  if ($args[0] -eq 'ls-files') { return @('README.md', 'PM/c_in-progress/feature.test.md') }
}
& .\\pm-workflow.ps1
`;
  return spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-Command', command], { cwd: f.root, encoding: 'utf8' });
}

function git(f, args) {
  const result = spawnSync('git', args, { cwd: f.root, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return result.stdout.trim();
}

function repository(t) {
  const f = fixture(t);
  f.remote = fs.mkdtempSync(path.join(os.tmpdir(), 'kap-pm-remote-'));
  t.after(() => fs.rmSync(f.remote, { recursive: true, force: true }));
  git(f, ['init', '-b', 'dev']);
  git(f, ['config', 'user.name', 'PM Test']);
  git(f, ['config', 'user.email', 'pm-test@example.invalid']);
  git(f, ['add', '--all']);
  git(f, ['commit', '-m', 'base']);
  git(f, ['init', '--bare', f.remote]);
  git(f, ['remote', 'add', 'origin', f.remote]);
  git(f, ['push', 'origin', 'dev']);
  git(f, ['switch', '-c', 'feature/test']);
  return f;
}

function invokeRepository(f, inputs, {
  changeDuringApproval = false, prState = 'MERGED', initialPrState = 'OPEN', mergeable = 'MERGEABLE',
  mergeStateStatus = 'CLEAN', existingPrUrl = null, priorPullRequests = [], reportedMergeHead = null
} = {}) {
  const quote = s => `'${s.replace(/'/g, "''")}'`;
  const existingPrJson = JSON.stringify(existingPrUrl ? [{
    number: 1, url: existingPrUrl, state: 'OPEN',
    headRefOid: git(f, ['rev-parse', 'HEAD']), mergeCommit: null
  }, ...priorPullRequests] : priorPullRequests);
  const command = `
$ErrorActionPreference = 'Stop'
$global:answers = [Collections.Generic.Queue[string]]::new()
${inputs.map(s => `$global:answers.Enqueue(${quote(s)})`).join('\n')}
function Read-Host {
  param($Prompt)
  Write-Host $Prompt
  if (${changeDuringApproval ? '$true' : '$false'} -and $Prompt -like 'Stage ALL*') {
    Set-Content -LiteralPath new.txt -Value 'changed during approval'
  }
  if (-not $global:answers.Count) { throw "Unexpected prompt: $Prompt" }
  $global:answers.Dequeue()
}
function Set-Clipboard {
  param($Value)
  Set-Content -LiteralPath ${quote(path.join(f.remote, 'prompt.txt'))} -Value $Value
  $messagePath = [regex]::Match($Value, '(?m)^\\s+(?<path>[^\\r\\n]*kap-commit-[^\\r\\n]+\\.txt)\\r?$').Groups['path'].Value.Trim()
  Set-Content -LiteralPath $messagePath -Value 'feat: implement test work'
  Add-Content -LiteralPath ${quote(f.task)} -Value 'Validation: test preparation completed.'
}
function gh {
  Add-Content -LiteralPath ${quote(path.join(f.remote, 'gh.log'))} -Value ($args -join ' ')
  $global:LASTEXITCODE = 0
  if ($args[1] -eq 'create') { return 'https://example.invalid/pr/1' }
  if ($args[1] -eq 'list') { return ${quote(existingPrJson)} }
  if ($args[1] -eq 'merge') {
    $head = & git rev-parse feature/test
    & git --git-dir ${quote(f.remote)} update-ref refs/heads/dev $head
  }
  if ($args[1] -eq 'view') {
    if ($args -contains 'state,mergeable,mergeStateStatus') {
      return (@{ state = ${quote(initialPrState)}; mergeable = ${quote(mergeable)}; mergeStateStatus = ${quote(mergeStateStatus)} } | ConvertTo-Json -Compress)
    }
    if ($args -contains 'state,headRefOid,mergeCommit') {
      $head = & git rev-parse feature/test
      $reportedHead = ${reportedMergeHead ? quote(reportedMergeHead) : '$head'}
      return (@{ state = ${quote(prState)}; headRefOid = $reportedHead; mergeCommit = @{ oid = $head } } | ConvertTo-Json -Compress)
    }
    return ${quote(prState)}
  }
}
& .\\pm-workflow.ps1
`;
  return spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-Command', command], {
    cwd: f.root, encoding: 'utf8'
  });
}

test('confirmed move records deployment date and updates incoming links', t => {
  const f = fixture(t);
  fs.appendFileSync(f.task, '\n[Sibling](<sibling task.md> "Details")\n');
  const result = invoke(f, ['2', '6', 'invalid', '2026-01-01', 'y', '0']);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.equal(fs.existsSync(f.task), false);
  assert.match(fs.readFileSync(path.join(f.root, 'PM', 'f_done', 'feature.test.md'), 'utf8'),
    /Production deployment date: 2026-01-01/);
  assert.match(fs.readFileSync(path.join(f.root, 'PM', 'f_done', 'feature.test.md'), 'utf8'),
    /\[Sibling\]\(<\.\.\/c_in-progress\/sibling task.md> "Details"\)/);
  assert.equal(fs.readFileSync(path.join(f.root, 'README.md'), 'utf8'),
    '[Task](PM/f_done/feature.test.md#purpose)\n');
});

test('a task can move to release candidate without a deployment date', t => {
  const f = fixture(t);
  const result = invoke(f, ['2', '5', 'y', '0']);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const task = path.join(f.root, 'PM', 'e_release-candidate', 'feature.test.md');
  assert.match(fs.readFileSync(task, 'utf8'), /Production deployment date: Pending deployment/);
  assert.equal(fs.readFileSync(path.join(f.root, 'README.md'), 'utf8'),
    '[Task](PM/e_release-candidate/feature.test.md#purpose)\n');
});

test('declined move changes no files', t => {
  const f = fixture(t);
  const before = fs.readFileSync(f.task, 'utf8');
  const result = invoke(f, ['2', '4', 'n', '0']);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(fs.readFileSync(f.task, 'utf8'), before);
});

function backlogOnDev(t) {
  const f = repository(t);
  git(f, ['switch', 'dev']);
  git(f, ['branch', '-d', 'feature/test']);
  const backlog = path.join(f.root, 'PM', 'a_backlog', 'feature.test.md');
  fs.renameSync(f.task, backlog);
  fs.writeFileSync(backlog, '# Test\n\nWorking branch: Pending assignment\nProduction deployment date: Pending deployment\n');
  git(f, ['add', '--all']);
  git(f, ['commit', '-m', 'prepare backlog task']);
  return f;
}

test('moving an unassigned task from clean dev can create and assign a working branch', t => {
  const f = backlogOnDev(t);
  const result = invokeRepository(f, ['o', '2', '1', '3', 'y', 'y', '', 'y', 'n']);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.equal(git(f, ['branch', '--show-current']), 'feature/test');
  assert.match(fs.readFileSync(f.task, 'utf8'), /Working branch: feature\/test/);
  assert.match(git(f, ['status', '--short']), /feature\.test\.md/);
});

test('declining branch creation preserves the move on dev', t => {
  const f = backlogOnDev(t);
  const result = invokeRepository(f, ['o', '2', '1', '3', 'y', 'n', 'n']);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.equal(git(f, ['branch', '--show-current']), 'dev');
  assert.match(fs.readFileSync(f.task, 'utf8'), /Working branch: Pending assignment/);
});

test('moving a task on dirty dev does not carry unrelated changes to a new branch', t => {
  const f = backlogOnDev(t);
  fs.writeFileSync(path.join(f.root, 'other.txt'), 'unrelated work');
  const result = invokeRepository(f, ['o', '2', '1', '3', 'y', 'n']);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.equal(git(f, ['branch', '--show-current']), 'dev');
  assert.match(result.stdout, /working tree already had changes/);
  assert.match(fs.readFileSync(f.task, 'utf8'), /Working branch: Pending assignment/);
  assert.equal(fs.readFileSync(path.join(f.root, 'other.txt'), 'utf8'), 'unrelated work');
});

test('Other can start a backlog task and create its working branch', t => {
  const f = backlogOnDev(t);
  const result = invokeRepository(f, ['o', '6', '1', 'y', 'y', '', 'y', 'n']);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /Start a task \(move to In progress/);
  assert.equal(git(f, ['branch', '--show-current']), 'feature/test');
  assert.match(fs.readFileSync(f.task, 'utf8'), /Working branch: feature\/test/);
});

test('Other can create a branch for an unassigned task already in progress', t => {
  const f = backlogOnDev(t);
  const backlog = path.join(f.root, 'PM', 'a_backlog', 'feature.test.md');
  fs.renameSync(backlog, f.task);
  git(f, ['add', '--all']);
  git(f, ['commit', '-m', 'move task to in progress']);
  const result = invokeRepository(f, ['o', '6', '1', 'y', '', 'y', 'n']);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.equal(git(f, ['branch', '--show-current']), 'feature/test');
  assert.match(fs.readFileSync(f.task, 'utf8'), /Working branch: feature\/test/);
});

test('Other start task does not replace an assigned working branch', t => {
  const f = repository(t);
  git(f, ['switch', 'dev']);
  const result = invokeRepository(f, ['o', '6', '1', 'n']);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /already references 'feature\/test'/);
  assert.equal(git(f, ['branch', '--show-current']), 'dev');
  assert.equal(git(f, ['status', '--short']), '');
});

test('Other start task leaves a dirty working tree untouched', t => {
  const f = backlogOnDev(t);
  fs.writeFileSync(path.join(f.root, 'other.txt'), 'unrelated work');
  const result = invokeRepository(f, ['o', '6', 'n']);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /Start a task from a clean dev working tree/);
  assert.equal(git(f, ['branch', '--show-current']), 'dev');
  assert.equal(fs.existsSync(f.task), false);
  assert.equal(fs.readFileSync(path.join(f.root, 'other.txt'), 'utf8'), 'unrelated work');
});

test('Other offers the existing review and commit flow on dirty dev', t => {
  const f = repository(t);
  git(f, ['switch', 'dev']);
  fs.writeFileSync(path.join(f.root, 'new.txt'), 'dev work\n');
  const result = invokeRepository(f, ['o', '7', '1', '', 'n']);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /Commit declined/);
  assert.ok(fs.readFileSync(path.join(f.remote, 'prompt.txt'), 'utf8').includes(f.task));
  assert.equal(git(f, ['diff', '--cached']), '');
});

test('Other offers the existing promotion flow on a clean working branch', t => {
  const f = repository(t);
  const result = invokeRepository(f, ['o', '5', 'n']);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /Promote working branch to dev for testing/);
  assert.equal(git(f, ['branch', '--show-current']), 'feature/test');
  assert.doesNotMatch(fs.readFileSync(path.join(f.remote, 'gh.log'), 'utf8'), /pr create|pr merge/);
});

test('selecting a task does not move it and working branches have no publish actions', t => {
  const f = fixture(t);
  const result = invoke(f, ['1', '1', '0'], 'feature/unmatched');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /No unique task/);
  assert.doesNotMatch(result.stdout, /Dev Publish|3\) Release/);
  assert.equal(fs.existsSync(f.task), true);
});

test('dev NoPush invokes the existing workflow with the correct arguments and exits', t => {
  const f = fixture(t);
  const result = invoke(f, ['4', 'y'], 'dev');
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.equal(fs.readFileSync(path.join(f.root, 'invoked.txt'), 'utf8').trim(), 'dev True');
});

test('main declines release without invoking it', t => {
  const f = fixture(t);
  const result = invoke(f, ['3', 'n'], 'main');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(fs.existsSync(path.join(f.root, 'invoked.txt')), false);
});

test('main invokes release after approval and exits', t => {
  const f = fixture(t);
  const result = invoke(f, ['3', 'y'], 'main');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(fs.existsSync(path.join(f.root, 'invoked.txt')), true);
});

test('destination collisions stop without overwriting a task', t => {
  const f = fixture(t);
  const destination = path.join(f.root, 'PM', 'd_in-review', 'feature.test.md');
  fs.copyFileSync(f.task, destination);
  const before = fs.readFileSync(destination, 'utf8');
  const result = invoke(f, ['2', '1', '4']);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Destination already exists/);
  assert.equal(fs.existsSync(f.task), true);
  assert.equal(fs.readFileSync(destination, 'utf8'), before);
});

test('invoked workflow errors stop the PM script explicitly', t => {
  const f = fixture(t);
  fs.writeFileSync(path.join(f.root, 'dev-publish.ps1'), 'throw "Publish failed"\n');
  const result = invoke(f, ['3', 'y'], 'dev');
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Publish failed/);
});

test('Clean is available on working branches and runs only after approval', t => {
  const f = fixture(t);
  const declined = invoke(f, ['3', 'n']);
  assert.equal(declined.status, 0, declined.stderr);
  assert.match(declined.stdout, /deletes ALL contents.*including application source files/);
  assert.equal(fs.existsSync(path.join(f.root, 'invoked.txt')), false);
  const approved = invoke(f, ['3', 'y']);
  assert.equal(approved.status, 0, approved.stderr);
  assert.equal(fs.existsSync(path.join(f.root, 'invoked.txt')), true);
});

test('suggested prompt rejects Enter as approval and No exits without displaying the menu', t => {
  const f = fixture(t);
  const result = invoke(f, ['', 'n'], 'feature/test', true);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Status: clean working tree/);
  assert.match(result.stdout, /Promote this branch to dev through a pull request/);
  assert.match(result.stdout, /Choose Yes, No, or Other explicitly/);
  assert.doesNotMatch(result.stdout, /Choose an action/);
});

test('Yes on dev suggests publishing but still requires separate execution approval', t => {
  const f = fixture(t);
  const result = invoke(f, ['y', 'n'], 'dev', true);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Publish dev for testing/);
  assert.equal(fs.existsSync(path.join(f.root, 'invoked.txt')), false);
});

test('shared branches explain choices without trying to match a task', t => {
  for (const branch of ['dev', 'main']) {
    const f = fixture(t);
    fs.writeFileSync(f.task, `# Test\n\nWorking branch: ${branch}\nProduction deployment date: Pending deployment\n`);
    const result = invoke(f, ['n'], branch, true);
    assert.equal(result.status, 0, result.stderr);
    assert.doesNotMatch(result.stdout, /No unique task|Task: feature.test/);
    assert.match(result.stdout, /\[N\]o:.*Exit without taking action/);
    assert.match(result.stdout, /\[O\]ther:.*Task management and other actions/);
    assert.match(result.stdout, branch === 'dev' ? /\[Y\]es:.*Publish dev for testing/ : /\[Y\]es:.*Run production release/);
  }
});

test('dirty branch copies task-aware prompt and commits AI edits only after approval', t => {
  const f = repository(t);
  fs.writeFileSync(path.join(f.root, 'new.txt'), 'new work\n');
  const result = invokeRepository(f, ['y', '', 'y', 'n']);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /Status: dirty working tree/);
  assert.match(result.stdout, /Status: clean working tree/);
  const review = result.stdout.indexOf('Review full changes with git diff');
  const banner = result.stdout.indexOf('SUGGESTED COMMIT MESSAGE');
  const message = result.stdout.indexOf('feat: implement test work', banner);
  const approval = result.stdout.indexOf('Stage ALL working-tree changes', message);
  assert.ok(review >= 0 && banner > review && message > banner && approval > message);
  const prompt = fs.readFileSync(path.join(f.remote, 'prompt.txt'), 'utf8');
  assert.ok(prompt.includes(f.task));
  assert.match(prompt, /Do not move task files/);
  assert.match(git(f, ['log', '-1', '--format=%B']), /feat: implement test work[\s\S]*Co-authored-by: Copilot/);
  assert.match(fs.readFileSync(f.task, 'utf8'), /Validation: test preparation completed/);
  assert.equal(git(f, ['status', '--short']), '');
  assert.equal(fs.existsSync(path.join(f.remote, 'gh.log')), false);
});

test('declining AI commit leaves file edits but does not stage or commit them', t => {
  const f = repository(t);
  const head = git(f, ['rev-parse', 'HEAD']);
  fs.writeFileSync(path.join(f.root, 'new.txt'), 'new work\n');
  const result = invokeRepository(f, ['y', '', 'n']);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.equal(git(f, ['rev-parse', 'HEAD']), head);
  assert.equal(git(f, ['diff', '--cached']), '');
  assert.match(fs.readFileSync(f.task, 'utf8'), /Validation: test preparation completed/);
});

test('dirty dev selects a task and offers publishing only after an approved AI commit', t => {
  const f = repository(t);
  git(f, ['switch', 'dev']);
  fs.writeFileSync(path.join(f.root, 'new.txt'), 'dev work\n');
  const result = invokeRepository(f, ['y', '1', '', 'y', 'n']);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const commitSuggestion = result.stdout.indexOf('Review and commit changes with AI assistance');
  const selection = result.stdout.indexOf('Choose the task for this work');
  const publishSuggestion = result.stdout.indexOf('Publish dev for testing');
  assert.ok(commitSuggestion >= 0 && selection > commitSuggestion && publishSuggestion > selection);
  assert.doesNotMatch(result.stdout, /No unique task/);
  assert.ok(fs.readFileSync(path.join(f.remote, 'prompt.txt'), 'utf8').includes(f.task));
  assert.equal(git(f, ['status', '--short']), '');
  assert.equal(git(f, ['branch', '--show-current']), 'dev');
  assert.equal(fs.existsSync(path.join(f.root, 'invoked.txt')), false);
});

test('cancelling task selection on dirty dev leaves changes untouched', t => {
  const f = repository(t);
  git(f, ['switch', 'dev']);
  const head = git(f, ['rev-parse', 'HEAD']);
  fs.writeFileSync(path.join(f.root, 'new.txt'), 'dev work\n');
  const result = invokeRepository(f, ['y', '0']);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.equal(git(f, ['rev-parse', 'HEAD']), head);
  assert.equal(git(f, ['diff', '--cached']), '');
  assert.equal(fs.existsSync(path.join(f.remote, 'prompt.txt')), false);
  assert.equal(fs.existsSync(path.join(f.root, 'invoked.txt')), false);
});

test('dirty main keeps the release suggestion rather than the AI commit flow', t => {
  const f = repository(t);
  git(f, ['switch', '-c', 'main']);
  fs.writeFileSync(path.join(f.root, 'new.txt'), 'release work\n');
  const result = invokeRepository(f, ['y', 'n']);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /Prepare a production release/);
  assert.doesNotMatch(result.stdout, /Review and commit changes with AI assistance|Choose the task/);
  assert.equal(fs.existsSync(path.join(f.remote, 'prompt.txt')), false);
});

test('approved PR promotion switches to dev and separately approves the In review update', t => {
  const f = repository(t);
  fs.writeFileSync(path.join(f.root, 'new.txt'), 'new work\n');
  git(f, ['add', '--all']);
  git(f, ['commit', '-m', 'test implementation']);
  const result = invokeRepository(f, ['y', 'n', 'y', 'y', 'y', 'y']);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.equal(git(f, ['branch', '--show-current']), 'dev');
  assert.equal(fs.existsSync(f.task), false);
  const task = path.join(f.root, 'PM', 'd_in-review', 'feature.test.md');
  assert.match(fs.readFileSync(task, 'utf8'), /Production deployment date: Pending deployment/);
  assert.match(fs.readFileSync(path.join(f.remote, 'gh.log'), 'utf8'), /pr merge .* --merge --match-head-commit/);
  assert.equal(git(f, ['status', '--short']), '');
  assert.equal(git(f, ['rev-parse', 'dev']), git(f, ['rev-parse', 'origin/dev']));
});

test('conflicting promotion stops before approval or any PR creation', t => {
  const f = repository(t);
  fs.writeFileSync(path.join(f.root, 'README.md'), 'feature version\n');
  git(f, ['add', '--all']);
  git(f, ['commit', '-m', 'feature edit']);
  git(f, ['switch', 'dev']);
  fs.writeFileSync(path.join(f.root, 'README.md'), 'dev version\n');
  git(f, ['add', '--all']);
  git(f, ['commit', '-m', 'dev edit']);
  git(f, ['push', 'origin', 'dev']);
  git(f, ['switch', 'feature/test']);
  const result = invokeRepository(f, ['y', 'n']);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Promotion conflict check failed/);
  const log = fs.readFileSync(path.join(f.remote, 'gh.log'), 'utf8');
  assert.doesNotMatch(log, /pr create|pr merge|push --set-upstream/);
  assert.equal(git(f, ['branch', '--show-current']), 'feature/test');
});

test('content changes during commit approval stop before staging', t => {
  const f = repository(t);
  const head = git(f, ['rev-parse', 'HEAD']);
  fs.writeFileSync(path.join(f.root, 'new.txt'), 'new work\n');
  const result = invokeRepository(f, ['y', '', 'y'], { changeDuringApproval: true });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Repository state changed during approval/);
  assert.equal(git(f, ['rev-parse', 'HEAD']), head);
  assert.equal(git(f, ['diff', '--cached']), '');
});

test('declining promotion does not push the working branch or create a PR', t => {
  const f = repository(t);
  fs.writeFileSync(path.join(f.root, 'new.txt'), 'new work\n');
  git(f, ['add', '--all']);
  git(f, ['commit', '-m', 'test implementation']);
  const result = invokeRepository(f, ['y', 'n', 'n']);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.equal(git(f, ['ls-remote', '--heads', 'origin', 'feature/test']), '');
  const log = fs.readFileSync(path.join(f.remote, 'gh.log'), 'utf8');
  assert.doesNotMatch(log, /pr create|push --set-upstream/);
});

test('declining the separate merge confirmation leaves the PR open and task in progress', t => {
  const f = repository(t);
  fs.writeFileSync(path.join(f.root, 'new.txt'), 'new work\n');
  git(f, ['add', '--all']);
  git(f, ['commit', '-m', 'test implementation']);
  const result = invokeRepository(f, ['y', 'n', 'y', 'n'], { prState: 'OPEN' });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /PR remains open for review/);
  assert.doesNotMatch(fs.readFileSync(path.join(f.remote, 'gh.log'), 'utf8'), /pr merge/);
  assert.equal(fs.existsSync(f.task), true);
  assert.equal(git(f, ['branch', '--show-current']), 'feature/test');
});

test('GitHub mergeability state prevents merge and provides a resumption path', t => {
  const f = repository(t);
  fs.writeFileSync(path.join(f.root, 'new.txt'), 'new work\n');
  git(f, ['add', '--all']);
  git(f, ['commit', '-m', 'test implementation']);
  const result = invokeRepository(f, ['y', 'n', 'y'], {
    prState: 'OPEN', mergeable: 'CONFLICTING', mergeStateStatus: 'DIRTY'
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /mergeable: CONFLICTING; merge state: DIRTY/);
  assert.match(result.stdout, /Rerun PM Workflow when GitHub reports it ready; the existing PR will be reused/);
  assert.doesNotMatch(fs.readFileSync(path.join(f.remote, 'gh.log'), 'utf8'), /pr merge/);
  assert.equal(git(f, ['branch', '--show-current']), 'feature/test');
  assert.equal(fs.existsSync(f.task), true);
});

test('resuming an existing PR does not create a duplicate pull request', t => {
  const f = repository(t);
  fs.writeFileSync(path.join(f.root, 'new.txt'), 'new work\n');
  git(f, ['add', '--all']);
  git(f, ['commit', '-m', 'test implementation']);
  const created = invokeRepository(f, ['y', 'n', 'y'], {
    prState: 'OPEN', mergeable: 'UNKNOWN', mergeStateStatus: 'UNKNOWN'
  });
  assert.equal(created.status, 0, created.stderr || created.stdout);

  const resumed = invokeRepository(f, ['y', 'y', 'n'], {
    prState: 'OPEN', existingPrUrl: 'https://example.invalid/pr/1'
  });
  assert.equal(resumed.status, 0, resumed.stderr || resumed.stdout);
  assert.match(resumed.stdout, /Resuming promotion with the existing PR/);
  assert.match(resumed.stdout, /PR remains open for review/);
  assert.equal((fs.readFileSync(path.join(f.remote, 'gh.log'), 'utf8').match(/pr create/g) || []).length, 1);
  assert.equal(git(f, ['branch', '--show-current']), 'feature/test');
});

test('resumes post-merge follow-up for a merged PR at the current branch head', t => {
  const f = repository(t);
  fs.writeFileSync(path.join(f.root, 'new.txt'), 'new work\n');
  git(f, ['add', '--all']);
  git(f, ['commit', '-m', 'test implementation']);
  const head = git(f, ['rev-parse', 'HEAD']);
  git(f, ['push', 'origin', 'feature/test:dev']);
  const result = invokeRepository(f, ['y', 'y', 'y'], {
    priorPullRequests: [{
      number: 1, url: 'https://example.invalid/pr/1', state: 'MERGED',
      headRefOid: head, mergeCommit: { oid: head }
    }]
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /Found the merged PR for this branch head/);
  assert.doesNotMatch(fs.readFileSync(path.join(f.remote, 'gh.log'), 'utf8'), /pr create|pr merge/);
  assert.equal(git(f, ['branch', '--show-current']), 'dev');
  assert.equal(fs.existsSync(path.join(f.root, 'PM', 'd_in-review', 'feature.test.md')), true);
});

test('post-merge follow-up stops if GitHub reports a different merged head', t => {
  const f = repository(t);
  fs.writeFileSync(path.join(f.root, 'new.txt'), 'new work\n');
  git(f, ['add', '--all']);
  git(f, ['commit', '-m', 'test implementation']);
  const result = invokeRepository(f, ['y', 'n', 'y', 'y'], {
    reportedMergeHead: 'a'.repeat(40)
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /merged PR does not match the branch head/);
  assert.equal(git(f, ['branch', '--show-current']), 'feature/test');
  assert.equal(fs.existsSync(f.task), true);
});

test('unfinished recovery for another promotion stops before pushing or creating a PR', t => {
  const f = repository(t);
  fs.writeFileSync(path.join(f.root, 'new.txt'), 'new work\n');
  git(f, ['add', '--all']);
  git(f, ['commit', '-m', 'test implementation']);
  fs.writeFileSync(path.join(f.root, '.git', 'kap-pm-promotion.json'), JSON.stringify({
    TaskName: 'feature.other', Branch: 'feature/other', Pr: 'https://example.invalid/pr/2',
    Head: 'a'.repeat(40)
  }));
  const result = invokeRepository(f, ['y']);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Another promotion has unfinished follow-up/);
  assert.equal(git(f, ['ls-remote', '--heads', 'origin', 'feature/test']), '');
  assert.equal(fs.existsSync(path.join(f.remote, 'gh.log')), false);
});

test('resumes a declined task-status move after restarting on dev', t => {
  const f = repository(t);
  fs.writeFileSync(path.join(f.root, 'new.txt'), 'new work\n');
  git(f, ['add', '--all']);
  git(f, ['commit', '-m', 'test implementation']);
  const first = invokeRepository(f, ['y', 'n', 'y', 'y', 'n']);
  assert.equal(first.status, 0, first.stderr || first.stdout);
  assert.equal(git(f, ['branch', '--show-current']), 'dev');
  assert.equal(fs.existsSync(f.task), true);

  const resumed = invokeRepository(f, ['y', 'y', 'y']);
  assert.equal(resumed.status, 0, resumed.stderr || resumed.stdout);
  assert.match(resumed.stdout, /Unfinished promotion follow-up for feature.test/);
  assert.equal(fs.existsSync(path.join(f.root, 'PM', 'd_in-review', 'feature.test.md')), true);
  assert.equal(git(f, ['status', '--short']), '');
  assert.equal(git(f, ['rev-parse', 'dev']), git(f, ['rev-parse', 'origin/dev']));
  assert.equal(fs.existsSync(path.join(f.root, '.git', 'kap-pm-promotion.json')), false);
});

test('restart leaves an uncommitted status move untouched and explains recovery', t => {
  const f = repository(t);
  fs.writeFileSync(path.join(f.root, 'new.txt'), 'new work\n');
  git(f, ['add', '--all']);
  git(f, ['commit', '-m', 'test implementation']);
  const first = invokeRepository(f, ['y', 'n', 'y', 'y', 'y', 'n']);
  assert.equal(first.status, 0, first.stderr || first.stdout);
  const changes = git(f, ['status', '--short']);
  const resumed = invokeRepository(f, ['n']);
  assert.equal(resumed.status, 0, resumed.stderr || resumed.stdout);
  assert.match(resumed.stdout, /promotion recovery will not stage them automatically/);
  assert.equal(git(f, ['status', '--short']), changes);
});

test('restart stops for review when a task-status commit has not been pushed', t => {
  const f = repository(t);
  fs.writeFileSync(path.join(f.root, 'new.txt'), 'new work\n');
  git(f, ['add', '--all']);
  git(f, ['commit', '-m', 'test implementation']);
  const first = invokeRepository(f, ['y', 'n', 'y', 'y', 'y', 'n']);
  assert.equal(first.status, 0, first.stderr || first.stdout);
  git(f, ['add', '--all']);
  git(f, ['commit', '-m', 'move task to review']);
  const head = git(f, ['rev-parse', 'HEAD']);
  const resumed = invokeRepository(f, ['y']);
  assert.equal(resumed.status, 0, resumed.stderr || resumed.stdout);
  assert.match(resumed.stdout, /Local dev differs from origin\/dev/);
  assert.equal(git(f, ['rev-parse', 'HEAD']), head);
  assert.notEqual(git(f, ['rev-parse', 'HEAD']), git(f, ['rev-parse', 'origin/dev']));
});

test('an earlier merged PR does not hide later work on the same branch', t => {
  const f = repository(t);
  const oldHead = git(f, ['rev-parse', 'HEAD']);
  fs.writeFileSync(path.join(f.root, 'new.txt'), 'later work\n');
  git(f, ['add', '--all']);
  git(f, ['commit', '-m', 'later work']);
  const result = invokeRepository(f, ['y', 'n', 'n'], {
    priorPullRequests: [{
      number: 1, url: 'https://example.invalid/pr/1', state: 'MERGED',
      headRefOid: oldHead, mergeCommit: { oid: oldHead }
    }]
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /Add a What's New notice/);
  assert.doesNotMatch(result.stdout, /Found the merged PR for this branch head/);
});

test('closed unmerged PR at current head stops instead of opening another PR', t => {
  const f = repository(t);
  fs.writeFileSync(path.join(f.root, 'new.txt'), 'new work\n');
  git(f, ['add', '--all']);
  git(f, ['commit', '-m', 'test implementation']);
  const head = git(f, ['rev-parse', 'HEAD']);
  const result = invokeRepository(f, ['y'], {
    priorPullRequests: [{
      number: 1, url: 'https://example.invalid/pr/1', state: 'CLOSED',
      headRefOid: head, mergeCommit: null
    }]
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /closed without merging/);
  assert.doesNotMatch(fs.readFileSync(path.join(f.remote, 'gh.log'), 'utf8'), /pr create|pr merge/);
  assert.equal(git(f, ['branch', '--show-current']), 'feature/test');
});

test('a reviewed notice is committed on the working branch before promotion approval', t => {
  const f = repository(t);
  fs.writeFileSync(path.join(f.root, 'new.txt'), 'new work\n');
  git(f, ['add', '--all']);
  git(f, ['commit', '-m', 'test implementation']);
  const result = invokeRepository(f, ['y', 'y', 'New feature!', 'Try the new feature.', 'y', 'n']);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const notices = JSON.parse(fs.readFileSync(path.join(f.root, 'docs', 'whats-new.json'), 'utf8'));
  assert.equal(notices.length, 1);
  assert.match(notices[0].id, /^\d{14}$/);
  assert.equal(notices[0].title, 'New feature!');
  assert.equal(notices[0].message, 'Try the new feature.');
  assert.equal(git(f, ['log', '-1', '--format=%s']), 'docs: add feature notice');
  assert.equal(git(f, ['status', '--short']), '');
  assert.equal(git(f, ['ls-remote', '--heads', 'origin', 'feature/test']), '');
  assert.doesNotMatch(fs.readFileSync(path.join(f.remote, 'gh.log'), 'utf8'), /push --set-upstream|pr create/);
});

test('declining notice creation leaves the working branch unchanged', t => {
  const f = repository(t);
  fs.writeFileSync(path.join(f.root, 'new.txt'), 'new work\n');
  git(f, ['add', '--all']);
  git(f, ['commit', '-m', 'test implementation']);
  const head = git(f, ['rev-parse', 'HEAD']);
  const result = invokeRepository(f, ['y', 'y', 'New', 'Message', 'n']);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.equal(git(f, ['rev-parse', 'HEAD']), head);
  assert.equal(fs.readFileSync(path.join(f.root, 'docs', 'whats-new.json'), 'utf8'), '[]\n');
  assert.equal(git(f, ['status', '--short']), '');
  assert.doesNotMatch(fs.readFileSync(path.join(f.remote, 'gh.log'), 'utf8'), /push --set-upstream|pr create/);
});

test('duplicate notice requires explicit confirmation before it is added', t => {
  const f = repository(t);
  const noticePath = path.join(f.root, 'docs', 'whats-new.json');
  fs.writeFileSync(noticePath, JSON.stringify([{
    id: '20261201000000', type: 'new-feature', title: 'Already announced', message: 'Existing message.'
  }]));
  git(f, ['add', '--all']);
  git(f, ['commit', '-m', 'add existing notice']);
  const head = git(f, ['rev-parse', 'HEAD']);
  const result = invokeRepository(f, ['y', 'y', 'Already announced', 'Existing message.', 'n']);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /same title and message already exists/);
  assert.match(result.stdout, /Duplicate notice skipped/);
  assert.equal(git(f, ['rev-parse', 'HEAD']), head);
  assert.equal(JSON.parse(fs.readFileSync(noticePath, 'utf8')).length, 1);
  assert.doesNotMatch(fs.readFileSync(path.join(f.remote, 'gh.log'), 'utf8'), /push --set-upstream|pr create/);
});

test('notice warnings can stop promotion after the notice is committed', t => {
  const f = repository(t);
  const noticePath = path.join(f.root, 'docs', 'whats-new.json');
  fs.writeFileSync(noticePath, JSON.stringify([{ id: '99991231235959', type: 'new-feature', title: 'Future', message: 'Test' }]));
  git(f, ['add', '--all']);
  git(f, ['commit', '-m', 'add future notice']);
  const result = invokeRepository(f, ['y', 'y', 'New', 'Message', 'y', 'n']);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /may be suppressed/);
  assert.match(result.stdout, /notice commit remains on the working branch/);
  assert.equal(JSON.parse(fs.readFileSync(noticePath, 'utf8')).length, 2);
  assert.equal(git(f, ['log', '-1', '--format=%s']), 'docs: add feature notice');
  assert.doesNotMatch(fs.readFileSync(path.join(f.remote, 'gh.log'), 'utf8'), /push --set-upstream|pr create/);
});
