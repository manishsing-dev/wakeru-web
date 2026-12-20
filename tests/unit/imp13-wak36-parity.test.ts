import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

test('IMP-13: web useSearchUsers debounces input and forwards AbortSignal cleanly', () => {
  const hookSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/hooks/useUsers.ts'),
    'utf8',
  );
  const apiSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/api/users.ts'),
    'utf8',
  );
  const debounceSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/hooks/useDebounce.ts'),
    'utf8',
  );
  const friendsSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/app/(traveler)/friends/FriendsClient.tsx'),
    'utf8',
  );

  assert.match(hookSrc, /useDebouncedValue\(query\.trim\(\),\s*delayMs\)/);
  assert.match(hookSrc, /queryFn:\s*async\s*\(\{\s*signal\s*\}\)/);
  assert.match(hookSrc, /usersApi\.searchUsers\(debouncedQuery,\s*1,\s*10,\s*signal\)/);
  assert.match(apiSrc, /signal\?:\s*AbortSignal/);
  assert.match(debounceSrc, /return delay <= 0 \? value : debouncedValue;/);
  assert.match(friendsSrc, /useDebouncedValue\(searchQuery,\s*250\)/);
});

test('WAK-36: Discover business detail normalizes verificationStatus casing', () => {
  const detailSrc = fs.readFileSync(
    path.resolve(
      process.cwd(),
      'src/app/(traveler)/discover/business/[id]/client-page.tsx',
    ),
    'utf8',
  );
  assert.doesNotMatch(
    detailSrc,
    /^\s*[^/]*business\.verificationStatus === 'VERIFIED'/m,
  );
  assert.match(
    detailSrc,
    /String\(business\.verificationStatus \|\| ''\)\.toLowerCase\(\) === 'verified'/,
  );
});
