import { Writable } from 'node:stream';
import readline from 'node:readline';
import { loadDbConfig } from '../config/env.js';
import {
  AccountError,
  buildProvisionSql,
  listAccounts,
  provisionAccount,
  renameDisplay,
  setEnabled,
  setPassword,
} from '../auth/accounts.js';
import { createDb, createPool } from '../db/client.js';
import { PASSWORD_MIN_LENGTH, passwordPolicyError } from '../auth/password.js';
import { describeError } from '../db/describe-error.js';

const USAGE = `Usage: npm run accounts -- <command> [options]

Commands:
  list
  provision [--slot 1|2] [--username NAME] [--display-name NAME] [--password-stdin] [--yes]
  set-password <username> [--password-stdin]
  disable <username>
  enable <username>
  rename-display <username> <display name>
  sql            Print SQL for both slots to paste into the database's SQL editor
                 (no database connection needed; only password hashes are printed)

Passwords are read from a hidden TTY prompt (entered twice), or from stdin with
--password-stdin. They are never accepted via arguments or environment variables.
Minimum password length: ${PASSWORD_MIN_LENGTH}.`;

interface ParsedArgs {
  positional: string[];
  flags: Map<string, string | true>;
}

function parseArgs(argv: string[]): ParsedArgs {
  const positional: string[] = [];
  const flags = new Map<string, string | true>();
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] ?? '';
    if (arg.startsWith('--')) {
      const name = arg.slice(2);
      if (name === 'password-stdin' || name === 'yes') {
        flags.set(name, true);
      } else {
        flags.set(name, argv[++i] ?? '');
      }
    } else {
      positional.push(arg);
    }
  }
  return { positional, flags };
}

function ask(question: string, hidden: boolean): Promise<string> {
  const muted = new Writable({
    write(_chunk, _enc, cb) {
      cb();
    },
  });
  const rl = readline.createInterface({
    input: process.stdin,
    output: hidden ? muted : process.stdout,
    terminal: true,
  });
  // Visible prompts must go through readline itself: it redraws the current line on input, which
  // would erase a question written separately. Hidden prompts write the question directly because
  // their readline output is muted.
  if (hidden) process.stdout.write(question);
  return new Promise((resolve) => {
    rl.question(hidden ? '' : question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write('\n');
      resolve(answer);
    });
  });
}

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
  }
  return Buffer.concat(chunks)
    .toString('utf8')
    .replace(/\r?\n$/, '');
}

function requireTty(): void {
  if (!process.stdin.isTTY) {
    throw new AccountError(
      'weak_password',
      'stdin is not a TTY. Use a terminal, or pass --password-stdin and pipe the password.',
    );
  }
}

async function obtainPassword(args: ParsedArgs): Promise<string> {
  if (args.flags.has('password-stdin')) return readStdin();
  requireTty();
  const first = await ask('Password: ', true);
  const second = await ask('Repeat password: ', true);
  if (first !== second) throw new AccountError('weak_password', 'Passwords do not match');
  return first;
}

/** Asks for a password (twice) until it matches and satisfies the policy, explaining each problem. */
async function askValidPassword(args: ParsedArgs): Promise<string> {
  for (;;) {
    let candidate: string;
    try {
      candidate = await obtainPassword(args);
    } catch (err) {
      console.info(`${describeError(err)}. Try again.`);
      continue;
    }
    const problem = passwordPolicyError(candidate);
    if (problem === null) return candidate;
    console.info(`${problem}. Try again.`);
  }
}

async function promptIfMissing(args: ParsedArgs, flag: string, question: string): Promise<string> {
  const given = args.flags.get(flag);
  if (typeof given === 'string' && given !== '') return given;
  requireTty();
  return ask(question, false);
}

async function main(): Promise<void> {
  const [command, ...rest] = process.argv.slice(2);
  const args = parseArgs(rest);
  if (!command || command === 'help' || command === '--help') {
    console.info(USAGE);
    return;
  }
  if (command === 'sql') {
    requireTty();
    const blocks: string[] = [];
    for (const slot of [1, 2]) {
      console.info(
        `\n--- Player ${String(slot)} ---  (password: at least ${String(PASSWORD_MIN_LENGTH)} characters, typed twice, hidden)`,
      );
      const username = await ask('Username (letters, numbers, _), e.g. golu: ', false);
      const displayName = await ask('Display name shown in the game, e.g. Golu: ', false);
      const password = await askValidPassword(args);
      blocks.push(await buildProvisionSql({ slot, username, displayName, password }));
    }
    console.info(
      `\nCopy everything between the lines into the SQL editor and press Run:\n${'-'.repeat(60)}\nBEGIN;\n${blocks.join('\n')}\nCOMMIT;\n${'-'.repeat(60)}`,
    );
    return;
  }
  const pool = createPool(loadDbConfig());
  const db = createDb(pool);
  try {
    switch (command) {
      case 'list': {
        const rows = await listAccounts(db);
        if (rows.length === 0) console.info('No accounts provisioned.');
        for (const r of rows) {
          console.info(
            [
              `slot=${r.slot}`,
              `username=${r.username}`,
              `displayName=${r.displayName ?? '-'}`,
              `enabled=${r.isEnabled}`,
              `lastLogin=${r.lastLoginAt?.toISOString() ?? 'never'}`,
            ].join('  '),
          );
        }
        break;
      }
      case 'provision': {
        const slot = Number(await promptIfMissing(args, 'slot', 'Slot (1 or 2): '));
        const username = await promptIfMissing(args, 'username', 'Username: ');
        const displayName = await promptIfMissing(args, 'display-name', 'Display name: ');
        const existing = (await listAccounts(db)).find((a) => a.slot === slot);
        let replaceExisting = false;
        if (existing) {
          if (args.flags.has('yes')) {
            replaceExisting = true;
          } else {
            requireTty();
            const answer = await ask(
              `Slot ${slot} already belongs to "${existing.username}". Replace it and sign out its sessions? Type "yes": `,
              false,
            );
            replaceExisting = answer.trim().toLowerCase() === 'yes';
            if (!replaceExisting) {
              console.info('Cancelled.');
              return;
            }
          }
        }
        const password = await obtainPassword(args);
        await provisionAccount(db, { slot, username, displayName, password, replaceExisting });
        console.info(`Provisioned slot ${slot}.`);
        break;
      }
      case 'set-password': {
        const username = rest.find((a) => !a.startsWith('--'));
        if (!username) throw new Error('Usage: set-password <username>');
        const password = await obtainPassword(args);
        await setPassword(db, username, password);
        console.info('Password updated; existing sessions were signed out.');
        break;
      }
      case 'disable':
      case 'enable': {
        const username = args.positional[0];
        if (!username) throw new Error(`Usage: ${command} <username>`);
        await setEnabled(db, username, command === 'enable');
        console.info(
          command === 'enable' ? 'Account enabled.' : 'Account disabled and signed out.',
        );
        break;
      }
      case 'rename-display': {
        const [username, ...nameParts] = args.positional;
        if (!username || nameParts.length === 0) {
          throw new Error('Usage: rename-display <username> <display name>');
        }
        await renameDisplay(db, username, nameParts.join(' '));
        console.info('Display name updated.');
        break;
      }
      default:
        console.error(`Unknown command: ${command}\n\n${USAGE}`);
        process.exitCode = 2;
    }
  } finally {
    await pool.end();
  }
}

main().catch((err: unknown) => {
  console.error(describeError(err));
  process.exitCode = 1;
});
