// PROTOTYPE - testnet-only agent wallet. Creates/loads a key file (gitignored) and prints the address.
import fs from 'node:fs';
import { DirectSecp256k1HdWallet } from '@cosmjs/proto-signing';
const KEY = new URL('./.agent-key-PROTOTYPE-wipe-me.json', import.meta.url);
export async function loadWallet() {
  let mnemonic;
  if (fs.existsSync(KEY)) mnemonic = JSON.parse(fs.readFileSync(KEY, 'utf8')).mnemonic;
  else {
    mnemonic = (await DirectSecp256k1HdWallet.generate(24, { prefix: 'me' })).mnemonic;
    fs.writeFileSync(KEY, JSON.stringify({ network: 'testnet-only', mnemonic }));
  }
  const wallet = await DirectSecp256k1HdWallet.fromMnemonic(mnemonic, { prefix: 'me' });
  const [acc] = await wallet.getAccounts();
  return { wallet, address: acc.address };
}
