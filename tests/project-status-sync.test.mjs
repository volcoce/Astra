import test from 'node:test';
import assert from 'node:assert/strict';
import { eventRequest, request, validateIssue, sync, referencedIssues, trustedPull, lifecyclePlan, acceptanceComplete, lifecycle, reconcile, linkedBody, milestonePlan } from '../scripts/update-project-status.mjs';

// The fixtures' plans and ::warning:: lines must not reach the real workflow log.
console.log = () => {};

const repo = { full_name: 'volcoce/Astra' };
const url = 'https://github.com/volcoce/Astra/issues/52';
const open = { number: 52, html_url: url, state: 'open', state_reason: null };
const event = {
  repository: repo, action: 'created', issue: { number: 52 },
  comment: { user: { login: 'volcoce' }, body: '/board in-progress' },
};

test('exact owner command only, no PR comments or other repositories', () => {
  assert.deepEqual(eventRequest(event, 'issue_comment', 'volcoce'), request(52, 'in-progress'));
  assert.equal(eventRequest(event, 'issue_comment', 'other'), null);
  assert.equal(eventRequest({ ...event, issue: { number: 82, pull_request: {} } }, 'issue_comment', 'volcoce'), null);
  assert.equal(eventRequest({ ...event, repository: { full_name: 'other/Astra' } }, 'issue_comment', 'volcoce'), null);
  assert.equal(eventRequest({ ...event, comment: { ...event.comment, body: '/board done\nextra' } }, 'issue_comment', 'volcoce'), null);
  assert.equal(eventRequest({ ...event, comment: { ...event.comment, user: { login: 'other' } } }, 'issue_comment', 'volcoce'), null);
  assert.throws(() => request('52;echo bad', 'done'));
  assert.throws(() => request(52, 'unknown'));
});

test('manual dispatch only from main and owner', () => {
  const e = { repository: repo, inputs: { issue: '52', status: 'blocked' } };
  assert.deepEqual(eventRequest(e, 'workflow_dispatch', 'volcoce', 'refs/heads/main'), request(52, 'blocked'));
  assert.equal(eventRequest(e, 'workflow_dispatch', 'volcoce', 'refs/heads/feature'), null);
});

test('Done requires completed closure; active states require open issue', () => {
  validateIssue(open, 'In Progress', '52');
  assert.throws(() => validateIssue(open, 'Done', '52'));
  assert.throws(() => validateIssue({ ...open, state: 'closed', state_reason: 'not_planned' }, 'Done', '52'));
  assert.throws(() => validateIssue({ ...open, state: 'closed', state_reason: 'completed' }, 'Ready', '52'));
  validateIssue({ ...open, state: 'closed', state_reason: 'completed' }, 'Done', '52');
  assert.throws(() => validateIssue({ ...open, pull_request: {} }, 'Ready', '52'));
});


function mock({ initial = 'Ready', missing = false, archived = false, incomplete = false,
  verify = true, viewer = 'volcoce', error = false } = {}) {
  const calls = [];
  let status = initial;
  const command = args => {
    calls.push(args);
    if (args[1] === 'repos/volcoce/Astra/issues/52') return open;
    assert.equal(args[1], 'graphql');
    const query = args.find(a => a.startsWith('query='));
    if (query.startsWith('query=mutation')) {
      if (verify) status = 'In Progress';
      return { data: { updateProjectV2ItemFieldValue: { projectV2Item: { id: 'I' } } } };
    }
    assert.ok(query.includes('user(login: $owner)'));
    assert.ok(args.includes('owner=volcoce'));
    assert.ok(args.includes('number=2'));
    if (error) return { errors: [{ message: 'Forbidden' }] };
    return { data: {
      viewer: { login: viewer },
      user: { login: 'volcoce', projectV2: {
        id: 'P', title: 'ASTRA', number: 2,
        fields: {
          pageInfo: { hasNextPage: false },
          nodes: [{ id: 'F', name: 'Status', options: [{ id: 'O', name: 'In Progress' }] }],
        },
        items: {
          pageInfo: { hasNextPage: incomplete },
          totalCount: missing ? 0 : 1,
          nodes: missing ? [] : [{
            id: 'I', isArchived: archived, content: { url },
            fieldValueByName: { name: status, optionId: status === 'In Progress' ? 'O' : 'R' },
          }],
        },
      } },
    } };
  };
  return { command, calls };
}

const writes = calls => calls.filter(a => a.some(v => v.startsWith('query=mutation')));

test('dry-run, exact mutation, idempotency, and verification', () => {
  const change = request(52, 'in-progress');
  const { command, calls } = mock();
  assert.equal(sync(change, false, command).result, 'dry-run');
  assert.equal(writes(calls).length, 0);
  assert.equal(sync(change, true, command).result, 'verified');
  assert.deepEqual(writes(calls)[0].slice(4), [
    '-f', 'project=P', '-f', 'item=I', '-f', 'field=F', '-f', 'option=O',
  ]);
  assert.equal(sync(change, true, command).result, 'unchanged');
  assert.equal(writes(calls).length, 1);
});

test('refuses missing, archived, incomplete, forbidden or wrong-owner project and unverifiable change', () => {
  const change = request(52, 'in-progress');
  for (const settings of [{ missing: true }, { archived: true }, { incomplete: true },
    { viewer: 'other' }, { error: true }]) {
    const { command, calls } = mock(settings);
    assert.throws(() => sync(change, true, command));
    assert.equal(writes(calls).length, 0);
  }
  assert.throws(() => sync(change, true, mock({ verify: false }).command));
});

const pull = {
  number: 90, html_url: 'https://github.com/volcoce/Astra/pull/90', node_id: 'PR90', merged_at: null,
  user: { login: 'volcoce' }, head: { repo }, base: { repo, ref: 'main' },
  body: 'Refs #52, #23.', state: 'open', draft: false,
};
test('explicit non-closing references and trusted PR only', () => {
  assert.deepEqual(referencedIssues(pull.body), ['52', '23']);
  assert.deepEqual(referencedIssues('Refs #52 and #23\nFixes #37\nMention #50'), ['52', '23']);
  assert.deepEqual(referencedIssues('Example Refs #52\nRefs #0\nRefs #52 extra'), []);
  assert.equal(trustedPull(pull), true);
  assert.equal(trustedPull({ ...pull, head: { repo: { full_name: 'fork/Astra' } } }), false);
  assert.equal(trustedPull({ ...pull, user: { login: 'other' } }), false);
});
test('draft, review, multiple PRs, partial merge and explicit blockers', () => {
  assert.equal(lifecyclePlan(open, 'Backlog', [{ ...pull, draft: true }]).status, 'In Progress');
  assert.equal(lifecyclePlan(open, 'In Progress', [pull]).status, 'In Review');
  assert.equal(lifecyclePlan(open, 'In Review', [pull, { ...pull, draft: true }]).status, 'In Review');
  assert.equal(lifecyclePlan(open, 'In Review', [], { finishedPull: true }).status, 'In Progress');
  assert.equal(lifecyclePlan(open, 'Blocked', [pull]).status, null);
  assert.equal(lifecyclePlan(open, 'Ready', []).status, null);
  assert.equal(lifecyclePlan(open, 'Done', []).status, 'Ready');
  assert.equal(lifecyclePlan(open, null, []).status, 'Backlog');
});
test('automatic Done requires completed issue and checked acceptance, not merge', () => {
  const closed = { ...open, state: 'closed', state_reason: 'completed', body: '- [x] verified' };
  assert.equal(acceptanceComplete(closed), true);
  assert.equal(lifecyclePlan(closed, 'In Review', []).status, 'Done');
  for (const issue of [{ ...closed, body: '- [x] verified\n- [ ] pending' },
    { ...closed, body: 'no checklist' }, { ...closed, state_reason: 'not_planned' },
    { ...closed, state_reason: 'duplicate' }]) {
    assert.equal(lifecyclePlan(issue, 'In Review', []).status, null);
  }
  assert.equal(lifecyclePlan({ ...closed, state: 'open' }, 'In Review', [], { finishedPull: true }).status, 'In Progress');
});
test('lifecycle events are owner-only and target trusted base, audit never applies', () => {
  const e = { repository: repo, action: 'opened', pull_request: pull };
  assert.deepEqual(lifecycle(e, 'pull_request', 'volcoce', 'refs/heads/main'),
    { numbers: ['52','23'], pull: '90', finishedPull: false, apply: true });
  assert.equal(lifecycle(e, 'pull_request', 'other', 'refs/heads/main'), null);
  assert.equal(lifecycle(e, 'pull_request_target', 'volcoce', 'refs/heads/main'), null);
  assert.equal(lifecycle({ ...e, pull_request: { ...pull, base: { repo, ref: 'feature' } } },
    'pull_request', 'volcoce', 'refs/pull/90/merge'), null);
  assert.deepEqual(lifecycle({ ...e, action: 'closed' }, 'pull_request', 'volcoce', 'refs/heads/main'),
    { numbers: ['52','23'], pull: '90', finishedPull: true, apply: true });
  assert.equal(lifecycle({ ...e, pull_request: { ...pull, head: { repo: { full_name: 'fork/Astra' } } } },
    'pull_request', 'volcoce', 'refs/heads/main'), null);
  const audit = { ...event, issue: { number: 23 }, comment: { user: { login: 'volcoce' }, body: '/board audit' } };
  assert.deepEqual(lifecycle(audit, 'issue_comment', 'volcoce'), { all: true, apply: false });
  assert.equal(lifecycle({ ...audit, issue: { number: 52 } }, 'issue_comment', 'volcoce'), null);
});
test('whole-board audit preserves explicit decisions and never writes', () => {
  const { command, calls } = mock({ initial: 'Ready' });
  const result = reconcile({ all: true, apply: false }, args => {
    if (args[1].includes('/pulls?')) return [[pull]];
    if (args[1].startsWith('repos/' + repo.full_name + '/issues?')) return [[open]];
    const response = command(args);
    const fields = response.data?.user?.projectV2?.fields?.nodes;
    if (fields) fields[0].options = ['Backlog','Ready','In Progress','In Review','Blocked','Done'].map(name => ({ name,id:name }));
    return response;
  });
  assert.deepEqual(result.map(r => [r.number, r.to, r.result]),
    [['52', 'In Review', 'pending']]);
  assert.equal(writes(calls).length, 0);
});

test('automatic writes recheck the live status and acceptance before mutation', () => {
  const change = request(52, 'in-progress');
  const { command, calls } = mock({ initial: 'Blocked' });
  assert.equal(sync(change, true, command, { from: 'Ready' }).result, 'conflict');
  assert.equal(writes(calls).length, 0);
  const closed = { ...open, state: 'closed', state_reason: 'completed', body: '- [ ] still pending' };
  const unchecked = args => args[1] === 'repos/volcoce/Astra/issues/52' ? closed : command(args);
  assert.throws(() => sync(request(52, 'done'), true, unchecked, { from: 'Ready', requireChecked: true }), /checklist changed/);
  assert.equal(writes(calls).length, 0);
});
test('editing a PR reference includes the former card for reconciliation', () => {
  const changed = { repository: repo, action: 'edited', pull_request: { ...pull, body: 'Refs #23.' },
    changes: { body: { from: 'Refs #52, #23.' } } };
  const context = lifecycle(changed, 'pull_request', 'volcoce', 'refs/heads/main');
  assert.deepEqual(context.numbers, ['23', '52']);
  assert.deepEqual(context.removed, ['52']);
  assert.equal(lifecyclePlan(open, 'In Review', [changed.pull_request], { removedReference: true }).status, 'In Progress');
});

// In-memory board: real cards, pages of two, and the native Backlog default on add.
function board({ cards = [], pulls = [], issues = [], stale = {} }) {
  const names = ['Backlog', 'Ready', 'In Progress', 'In Review', 'Blocked', 'Done'];
  const items = cards.map(([url, name, isArchived = false], i) => ({ id: 'I' + i, url, name, isArchived }));
  const writes = [];
  const command = args => {
    const path = args[1];
    if (args[1] === '-X' && args[3].includes('/pulls/')) {
      const target = pulls.find(p => args[3].endsWith('/pulls/' + p.number));
      writes.push('link');
      target.body = args[5].slice('body='.length);
      return { body: target.body };
    }
    if (/\/pulls\/\d+$/.test(path)) return pulls.find(p => path.endsWith('/pulls/' + p.number));
    if (args[1] === '-X') {
      const target = pulls.find(p => args[3].endsWith('/issues/' + p.number));
      writes.push('milestone');
      target.milestone = { number: Number(args[5].split('=')[1]) };
      return { milestone: target.milestone };
    }
    if (path.includes('/pulls?')) return [pulls.map(p => ({ ...p, ...stale[p.number] }))];
    if (path.includes('/issues?')) return [issues];
    if (path.includes('/issues/')) {
      const number = Number(path.split('/').at(-1));
      const pr = pulls.find(p => p.number === number);
      return pr ? { number, html_url: pr.html_url, state: pr.state, milestone: pr.milestone, pull_request: { merged_at: pr.merged_at } }
        : issues.find(i => i.number === number);
    }
    const v = Object.fromEntries(args.slice(2).filter(a => a.includes('=')).map(a => [a.slice(0, a.indexOf('=')), a.slice(a.indexOf('=') + 1)]));
    const item = items.find(i => i.id === v.item);
    if (v.query.startsWith('mutation')) {
      writes.push(v.query.match(/(\w+)\(input/)[1]);
      if (v.query.includes('addProjectV2ItemById')) {
        const content = [...pulls, ...issues].find(c => c.node_id === v.content);
        items.push({ id: 'N' + content.number, url: content.html_url, name: 'Backlog', isArchived: false });
        return { data: { addProjectV2ItemById: { item: { id: 'N' + content.number } } } };
      }
      if (v.query.includes('archiveProjectV2Item')) {
        item.isArchived = true;
        return { data: { archiveProjectV2Item: { item: { id: item.id } } } };
      }
      item.name = v.option;
      return { data: { updateProjectV2ItemFieldValue: { projectV2Item: { id: item.id } } } };
    }
    const start = Number(v.after ?? 0);
    return { data: { viewer: { login: 'volcoce' }, user: { login: 'volcoce', projectV2: {
      id: 'P', title: 'ASTRA', number: 2,
      fields: { pageInfo: { hasNextPage: false }, nodes: [{ id: 'F', name: 'Status', options: names.map(name => ({ id: name, name })) }] },
      items: { totalCount: items.length,
        pageInfo: { hasNextPage: start + 2 < items.length, endCursor: String(start + 2) },
        nodes: items.slice(start, start + 2).map(i => ({ id: i.id, isArchived: i.isArchived, content: { url: i.url },
          fieldValueByName: i.name && { name: i.name, optionId: i.name } })) },
    } } } };
  };
  const state = () => Object.fromEntries(items.map(i => [i.url.split('/').at(-1), i.isArchived ? 'archived' : i.name]));
  return { command, writes, state };
}
const makePull = (number, extra = {}) => ({ ...pull, number, body: '', node_id: 'PR' + number,
  html_url: 'https://github.com/volcoce/Astra/pull/' + number, ...extra });
const recent = new Date().toISOString();
const noPause = () => {};
const prEvent = (action, pr) => lifecycle({ repository: repo, action, pull_request: pr }, 'pull_request', 'volcoce', 'refs/heads/main');

test('a PR gets a link to its issue, never a card', () => {
  const pr = makePull(125, { body: 'Refs #52', draft: true });
  const b = board({ pulls: [pr], cards: [[url, 'Ready']], issues: [open] });
  reconcile(prEvent('opened', pr), b.command, noPause);
  assert.deepEqual(b.state(), { 52: 'In Progress' });
  assert.equal(pr.body, 'Refs #52\nBoard link, the issue stays open: closes #52');
  assert.deepEqual(referencedIssues(pr.body), ['52']);
  const before = b.writes.length;
  reconcile(prEvent('edited', pr), b.command, noPause);
  assert.equal(b.writes.length, before);
});
test('link text keeps the body, skips links already there and matches whole numbers', () => {
  assert.equal(linkedBody('a\r\nRefs #5 and #52\r\nb', ['5', '52']),
    'a\r\nRefs #5 and #52\r\nBoard link, the issue stays open: closes #5, closes #52\r\nb');
  assert.equal(linkedBody('Refs #5\nFixes #5', ['5']), null);
  assert.match(linkedBody('Refs #5\nCloses #52', ['5']), /closes #5$/m);
});
test('the board link follows the Refs lines and leaves author text alone', () => {
  const linked = 'Refs #52\nBoard link, the issue stays open: closes #52\nFixes #7';
  assert.equal(linkedBody(linked, ['52']), null);
  assert.equal(linkedBody(linked.replace('Refs #52', 'Refs #53'), ['53']),
    'Refs #53\nBoard link, the issue stays open: closes #53\nFixes #7');
  assert.equal(linkedBody(linked.replace('Refs #52\n', ''), []), 'Fixes #7');
  assert.equal(linkedBody('no reference', []), null);
  assert.equal(linkedBody(null, []), null);
});
test('a card archived by a parallel run is accepted, any other archive failure is not', () => {
  const pr = makePull(125);
  for (const archivedElsewhere of [true, false]) {
    const b = board({ pulls: [pr], cards: [[pr.html_url, 'Done']] });
    let refused = false;
    const command = args => {
      if (args.some(a => a.includes('archiveProjectV2Item('))) {
        if (archivedElsewhere) b.command(args);
        refused = true;
        return { data: { archiveProjectV2Item: { item: null } } };
      }
      return b.command(args);
    };
    const run = () => reconcile({ all: true, apply: true }, command, noPause);
    if (archivedElsewhere) run(); else assert.throws(run, /card mutation/);
    assert.equal(refused, true);
  }
});
test('whole-board run archives PR cards, adds missing issues and links recent PRs', () => {
  const pulls = [makePull(109, { draft: true, body: 'Refs #52' }), makePull(105),
    makePull(124, { state: 'closed', merged_at: recent, body: 'Refs #52' }),
    makePull(50, { state: 'closed', merged_at: '2020-01-01T00:00:00Z', body: 'Refs #52' }),
    makePull(51, { state: 'closed', body: 'Refs #52' }),
    makePull(60, { user: { login: 'other' }, body: 'Refs #52' })];
  const issue = (number, extra) => ({ ...open, number, node_id: 'ISSUE' + number,
    html_url: 'https://github.com/volcoce/Astra/issues/' + number, ...extra });
  const issues = [open, issue(53), issue(54), issue(55, { state: 'closed', state_reason: 'not_planned' }), issue(56)];
  const b = board({ pulls, issues, cards: [[url, 'Blocked'], [issues[1].html_url, 'Ready'],
    [issues[2].html_url, 'Ready', true], [pulls[1].html_url, 'In Review'], [pulls[2].html_url, 'Done']] });
  let waits = 0;
  reconcile({ all: true, apply: true }, b.command, () => { waits += 1; });
  assert.deepEqual(b.state(), { 52: 'Blocked', 53: 'Ready', 54: 'archived', 56: 'Backlog', 105: 'archived', 124: 'archived' });
  assert.deepEqual(pulls.filter(p => p.body.includes('closes')).map(p => p.number), [109, 124]);
  assert.equal(waits, 1);
});
test('a newly opened issue gets its card', () => {
  const issue = { ...open, node_id: 'ISSUE52' };
  const context = lifecycle({ repository: repo, action: 'opened', issue }, 'issues', 'volcoce', 'refs/heads/main');
  const b = board({ issues: [issue] });
  reconcile(context, b.command, noPause);
  assert.deepEqual(b.state(), { 52: 'Backlog' });
});

test('a PR takes the milestone of its first referenced issue, never replacing one', () => {
  const issues = [{ ...open, milestone: null }, { ...open, number: 53, milestone: { number: 5, title: 'Rust' } }];
  assert.equal(milestonePlan(makePull(1, { body: 'Refs #52, #53' }), issues).number, 5);
  assert.equal(milestonePlan(makePull(1, { body: 'Refs #53', milestone: { number: 2 } }), issues), null);
  assert.equal(milestonePlan(makePull(1, { body: 'Refs #53', state: 'closed' }), issues), null);
  assert.ok(milestonePlan(makePull(1, { body: 'Refs #52' }), issues).missing);
  assert.ok(milestonePlan(makePull(1), issues).missing);
});
test('opening a PR sets its milestone; a concurrent choice is kept', () => {
  const issues = [{ ...open, milestone: { number: 5, title: 'Rust' } }];
  for (const [chosen, expected] of [[undefined, 5], [{ number: 2 }, 2]]) {
    const pr = makePull(125, { body: 'Refs #52', milestone: chosen });
    const b = board({ pulls: [pr], issues, cards: [[url, 'In Review']], stale: { 125: { milestone: null } } });
    reconcile(prEvent('opened', pr), b.command, noPause);
    assert.equal(pr.milestone.number, expected);
  }
});
