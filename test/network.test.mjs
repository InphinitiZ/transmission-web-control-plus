import test from 'node:test';
import assert from 'node:assert/strict';
import { featureClient } from './feature-client.mjs';

function fixture(version = 19) {
  const client = featureClient('network', version);
  const session = {
    'rpc-version': version, 'peer-port': 51413, 'peer-port-random-on-start': false, 'utp-enabled': true,
    ...(version >= 18 ? { preferred_transports: ['utp', 'tcp'], sequential_download: false } : {}),
  };
  client.capabilities = client.rpcCapabilities(session);
  const before = structuredClone(session);
  const calls = [];
  const behavior = {
    set: args => Object.assign(session, args),
    test: ({ ip_protocol }) => ip_protocol ? { ip_protocol, 'port-is-open': ip_protocol === 'ipv4' } : { 'port-is-open': false }
  };
  client.rpc = async (method, args = {}) => {
    calls.push({ method, args: structuredClone(args) });
    if (method === 'session-get') return structuredClone(session);
    if (method === 'session-set') return behavior.set(args);
    if (method === 'port-test') return behavior.test(args);
    assert.fail(method);
  };
  return { session, before, client, calls, behavior, save: args => client.saveSession(args, before.sequential_download, before),
    testPorts: client.network.testPorts, writes: () => calls.filter(x => x.method === 'session-set') };
}

test('legacy checks test the active port once without writing or choosing an address family', async () => {
  const { testPorts, calls, writes } = fixture(17);
  const check = await testPorts('all');
  assert.equal(check.port, 51413);
  assert.deepEqual(structuredClone(check.results), [{ family: null, status: 'closed' }]);
  assert.deepEqual(calls, ['session-get', 'port-test', 'session-get'].map(method => ({ method, args: {} })));
  await assert.rejects(testPorts('ipv4'), /unsupported/);
  assert.equal(calls.filter(c => c.method === 'port-test').length, 1);
  assert.deepEqual(writes(), []);
});

test('dual stack uses the current listening port, checks each family and never sends a draft', async () => {
  const { testPorts, session, calls, writes } = fixture(18);
  session['peer-port'] = 42000;
  let started;
  const check = await testPorts('all', port => { started = port; });
  assert.equal(started, 42000);
  assert.equal(check.port, 42000);
  assert.deepEqual(structuredClone(check.results), [{ family: 'ipv4', status: 'open' }, { family: 'ipv6', status: 'closed' }]);
  await testPorts('ipv6');
  assert.deepEqual(calls.filter(c => c.method === 'port-test').map(c => c.args),
    [{ ip_protocol: 'ipv4' }, { ip_protocol: 'ipv6' }, { ip_protocol: 'ipv6' }]);
  await assert.rejects(testPorts('bogus'), /unsupported/);
  assert.deepEqual(writes(), []);
});

test('reject malformed responses, wrong protocols and network failures independently of closed ports', async () => {
  const { behavior, testPorts } = fixture();
  for (const response of [undefined, {}, { ip_protocol: 'ipv4', 'port-is-open': 0 },
    { ip_protocol: 'ipv6', 'port-is-open': false }, { ip_protocol: 'ipv4', 'port-is-open': 'false' }]) {
    behavior.test = () => response;
    assert.equal((await testPorts('ipv4')).results[0].status, 'invalid');
  }
  for (const reason of ['noResponse', 'offline', 'auth', 'rejected', 'private server message']) {
    behavior.test = ({ ip_protocol }) => {
      if (ip_protocol === 'ipv6') throw new Error(reason);
      return { ip_protocol, port_is_open: true };
    };
    const result = (await testPorts('all')).results;
    assert.equal(result[0].status, 'open');
    assert.equal(result[1].status, ['rejected', 'private server message'].includes(reason) ? 'failed' : reason);
  }
});

test('reject a stale port or a changed RPC version, even after a positive test', async () => {
  const { session, testPorts, behavior, calls } = fixture();
  behavior.test = ({ ip_protocol }) => {
    session['peer-port']++;
    return { ip_protocol, 'port-is-open': true };
  };
  await assert.rejects(testPorts('ipv4'), /changed/);
  session['rpc-version'] = 17;
  await assert.rejects(testPorts('all'), /changed/);
  session['peer-port'] = 0;
  await assert.rejects(testPorts('all'), /invalid/);
  assert.equal(calls.filter(c => c.method === 'port-test').length, 1);
});

test('transport preference requires a known full list on RPC 18+ and never sends the old flag', async () => {
  for (const list of [['tcp'], ['utp'], ['tcp', 'utp'], ['utp', 'tcp']]) {
    const { client, save, writes } = fixture();
    assert.ok(client.capabilities.transportPreferences);
    const args = { preferred_transports: list };
    assert.deepEqual((await save(args)).preferred_transports, list);
    assert.deepEqual(writes(), [{ method: 'session-set', args }]);
  }
  const { save, client, calls, session } = fixture();
  for (const value of [null, undefined, [], 'tcp', ['tcp', 'tcp'], ['quic'], ['utp', 'h3']]) {
    assert.equal(client.rpcCapabilities({ ...session, preferred_transports: value }).transportPreferences, false);
    await assert.rejects(save({ preferred_transports: value }), /invalid/);
  }
  await assert.rejects(save({ 'utp-enabled': false, preferred_transports: ['tcp'] }), /invalid/);
  assert.deepEqual(calls, []);
  const legacy = fixture(17);
  await assert.rejects(legacy.save({ preferred_transports: ['tcp'] }), /invalid/);
  assert.equal((await legacy.save({ 'utp-enabled': false }))['utp-enabled'], false);
});

test('explicit saves check port range, unrelated changes, preferences, and lost replies without a retry', async () => {
  const next = { 'peer-port': 51777, preferred_transports: ['tcp', 'utp'], sequential_download: true };
  for (const mode of ['stale', 'random', 'ignored', 'lost', 'offline']) {
    const { session, save, behavior, writes } = fixture();
    if (mode === 'stale') session.preferred_transports = ['tcp'];
    if (mode === 'random') session['peer-port-random-on-start'] = true;
    behavior.set = args => {
      if (mode === 'ignored') return;
      if (mode !== 'offline') Object.assign(session, args);
      throw new Error('offline');
    };
    const saving = save(next);
    if (mode === 'lost') assert.equal((await saving)['peer-port'], 51777);
    else await assert.rejects(saving, ['stale', 'random'].includes(mode) ? /changed/ : /unverified/);
    assert.equal(writes().length, ['stale', 'random'].includes(mode) ? 0 : 1);
  }
  const { save, writes } = fixture();
  for (const value of [-1, 0, 1.5, 65536, '51413', NaN]) await assert.rejects(save({ 'peer-port': value }), /invalid/);
  assert.deepEqual(writes(), []);
});
