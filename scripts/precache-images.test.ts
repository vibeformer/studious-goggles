import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { fixtureLesson } from '../src/content/test-fixture';
import { imageGlobPatterns, shippedImageFiles } from './precache-images';

const image = (file: string) => ({
  file,
  alt: 'A painting',
  credit: { title: 'T', artist: 'A', date: '1503', license: 'PD-Art', commonsUrl: 'https://commons.wikimedia.org/wiki/File:X.jpg' },
});

let dir = '';
afterEach(() => dir && rmSync(dir, { recursive: true, force: true }));

describe('shippedImageFiles', () => {
  it('lists the artworks of shipped chapters only, once each', () => {
    dir = mkdtempSync(join(tmpdir(), 'kk-packs-'));
    const a = fixtureLesson('demo-01', 1);
    a.learn = [{ ...a.learn[0], image: image('mona-lisa.jpg') }, { ...a.learn[0], image: image('a-print.webp') }];
    const b = fixtureLesson('demo-02', 2);
    b.learn = [{ ...b.learn[0], image: image('mona-lisa.jpg') }];
    const unshipped = fixtureLesson('other-01', 1);
    unshipped.learn = [{ ...unshipped.learn[0], image: image('not-shipped.jpg') }];
    writeFileSync(join(dir, 'course.json'), JSON.stringify({ chapters: [{ id: 'demo', levels: [] }] }));
    writeFileSync(join(dir, 'demo.json'), JSON.stringify({ chapterId: 'demo', lessons: [a, b] }));
    writeFileSync(join(dir, 'other.json'), JSON.stringify({ chapterId: 'other', lessons: [unshipped] }));
    expect(shippedImageFiles(dir)).toEqual(['a-print.webp', 'mona-lisa.jpg']);
    expect(imageGlobPatterns(dir)).toEqual(['art/commons/a-print.webp', 'art/commons/mona-lisa.jpg']);
  });

  it('is empty before the packs are built', () => {
    expect(shippedImageFiles(join(tmpdir(), 'kk-no-such-dir'))).toEqual([]);
  });
});
