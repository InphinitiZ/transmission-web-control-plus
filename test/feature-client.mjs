import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

// Load the same classic scripts as the Web UI, without a DOM or a network transport.
export function featureClient(module, version = 19) {
  const sandbox = { URL };
  for (const name of ['rpc-wire', 'transmission', 'inspector', module]) {
    const file = 'src/tr-web-control/script/' + name + '.js';
    runInNewContext(readFileSync(file, 'utf8'), sandbox, { filename: file });
  }
  const client = sandbox.transmission;
  client.capabilities = client.rpcCapabilities({ 'rpc-version': version });
  client.rpc = async () => { throw new Error('Unexpected RPC'); };
  return client;
}
