import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createMediaToken,
  resolveChunkDir,
  resolveVaultFile,
  sanitizeStorageKey,
  verifyMediaToken,
} from '../server/storage.ts';
import { dirtyDozenCases } from '../firestore.rules.test.ts';

test('sanitizeStorageKey accepts safe nested asset keys', () => {
  const key = sanitizeStorageKey('/videos/170000-sample-film.mp4');
  assert.equal(key, 'videos/170000-sample-film.mp4');
});

test('sanitizeStorageKey rejects path traversal attempts', () => {
  assert.throws(() => sanitizeStorageKey('../etc/passwd'), /Invalid storage key/);
  assert.throws(() => sanitizeStorageKey('videos/../../secret.key'), /Invalid storage key/);
  assert.throws(() => sanitizeStorageKey('videos/file with spaces;rm -rf.mp4'), /Invalid storage key/);
});

test('resolveVaultFile and resolveChunkDir enforce directory confinement', () => {
  const safeFile = resolveVaultFile('posters/poster_01.jpg');
  assert.ok(safeFile.includes('posters'));
  assert.throws(() => resolveChunkDir('../outside'), /Invalid upload ID/);
});

test('signed media tokens verify valid payloads and reject tampering or expiry', () => {
  const token = createMediaToken({
    storageKey: 'videos/demo_film.mp4',
    mode: 'download',
    expiresInSeconds: 60,
    downloadName: 'demo-film-720p.mp4',
  });
  const decoded = verifyMediaToken(token);
  assert.equal(decoded.storageKey, 'videos/demo_film.mp4');
  assert.equal(decoded.mode, 'download');
  assert.equal(decoded.downloadName, 'demo-film-720p.mp4');

  const tampered = `${token.slice(0, -4)}AAAA`;
  assert.throws(() => verifyMediaToken(tampered), /signature mismatch|Invalid/);

  const expired = createMediaToken({
    storageKey: 'videos/demo_film.mp4',
    mode: 'stream',
    expiresInSeconds: -10,
  });
  assert.throws(() => verifyMediaToken(expired), /expired/);
});

test('Firestore security Dirty Dozen specification covers all 12 adversarial cases', () => {
  assert.equal(dirtyDozenCases.length, 12);
});
