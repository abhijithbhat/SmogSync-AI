import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const tracked = [...new Set(execFileSync('git', ['ls-files', '-c', '-o', '--exclude-standard', '-z'], { encoding: 'utf8' }).split('\0'))]
  .filter((file) => file && existsSync(file));
const patterns = [
  /AIza[0-9A-Za-z_-]{35}/,
  /(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{20,})/,
  /(?:AKIA|ASIA)[A-Z0-9]{16}/,
  /-----BEGIN (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----/,
  /\bsk-(?:proj-)?[A-Za-z0-9_-]{30,}/,
];
const total = tracked.reduce((size, file) => size + statSync(file).size, 0);
const built = readdirSync('dist', { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => join(entry.parentPath, entry.name));
const count = (files, checks) => files.filter((file) => {
  const bytes = readFileSync(file);
  return checks.some((check) => check.test(bytes.toString('utf8')));
}).length;
const sourceMatches = count(tracked, patterns);
const buildMatches = count(built, [...patterns, /GEMINI_API_KEY/]);
console.log(JSON.stringify({ releaseInputBytes: total, sourceMatches, buildMatches }));
if (sourceMatches || buildMatches || total >= 5_000_000) process.exitCode = 1;
