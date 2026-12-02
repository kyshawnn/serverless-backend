import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import test from 'node:test';
import {
  buildDetailPayload,
  buildSupabaseAnimeRow,
  buildSupabaseEpisodeRows,
  cleanAnimeTitle,
  cleanMergedCatalog,
  isCachedDetailPoisoned,
  isPoisonedKuronimeEpisodeSlug,
  isRealKuronimeSlug,
  normalizeCanonicalAnimeKey,
  parseKaerunimeRscHome,
  parseKuronimeDetailEpisodesFromHtml,
  parseKuronimeDetailMetadataFromHtml,
  parseKuronimeHtmlCards,
  parseSokujaHtmlArticles,
  sanitizeSlugFilename
} from './sync-catalog.mjs';

test('cleanMergedCatalog prioritizes Sokuja and strictly deduplicates bilingual synonyms', () => {
  const sokuja = [
    {
      slug: 'one-piece-subtitle-indonesia',
      title: 'One Piece',
      coverUrl: 'https://x6.sokuja.uk/op.jpg',
      backdropUrl: 'https://x6.sokuja.uk/op.jpg',
      rating: '8.9',
      genres: ['Action', 'Adventure']
    },
    {
      slug: 'shingeki-no-kyojin-sub-indo',
      title: 'Shingeki no Kyojin',
      coverUrl: 'https://x6.sokuja.uk/aot.jpg',
      backdropUrl: 'https://x6.sokuja.uk/aot.jpg',
      rating: '9.0',
      genres: ['Action']
    }
  ];

  const kuronime = [
    {
      slug: 'kuro-one-piece',
      title: 'One Piece Subtitle Indonesia',
      coverUrl: 'https://kuronime.sbs/op.jpg',
      backdropUrl: 'https://kuronime.sbs/op.jpg',
      rating: '8.8',
      genres: ['Fantasy']
    },
    {
      slug: 'kuro-attack-on-titan',
      title: 'Attack on Titan',
      coverUrl: 'https://kuronime.sbs/aot.jpg',
      backdropUrl: 'https://kuronime.sbs/aot.jpg',
      rating: '9.0',
      genres: ['Drama']
    },
    {
      slug: 'kuro-bleach',
      title: 'Bleach',
      coverUrl: 'https://kuronime.sbs/bleach.jpg',
      backdropUrl: 'https://kuronime.sbs/bleach.jpg',
      rating: '8.1',
      genres: ['Action']
    }
  ];

  const merged = cleanMergedCatalog(sokuja, kuronime);
  assert.equal(merged.length, 3);
  assert.equal(merged.some((a) => a.slug === 'one-piece-subtitle-indonesia'), true);
  assert.equal(merged.some((a) => a.slug === 'kuro-one-piece'), false);
  assert.equal(merged.some((a) => a.slug === 'kuro-attack-on-titan'), false);
  assert.equal(merged.some((a) => a.slug === 'kuro-bleach'), true);
});

test('HTML parsers ignore inline SVG placeholders and prefer real lazy poster images', () => {
  const sokujaHtml = `
    <article class="bs">
      <a href="https://x6.sokuja.uk/anime/ai-no-idenshi-sub-indo/" title="Ai no Idenshi Subtitle Indonesia">
        <img class="ts-post-image" src="data:image/svg+xml;base64,AAA" data-lazy-src="https://x6.sokuja.uk/wp-content/uploads/ai.jpg" />
        <div class="tt"><h2>Ai no Idenshi</h2></div>
        <div class="numscore">7.9</div>
      </a>
    </article>
  `;
  const parsedSokuja = parseSokujaHtmlArticles(sokujaHtml);
  assert.equal(parsedSokuja.length, 1);
  assert.equal(parsedSokuja[0].slug, 'ai-no-idenshi-sub-indo');
  assert.equal(parsedSokuja[0].coverUrl, 'https://x6.sokuja.uk/wp-content/uploads/ai.jpg');

  const kuroHtml = `
    <article class="bs">
      <a href="https://kuronime.sbs/anime/naruto-sub-indo/" title="Naruto">
        <img src="https://i0.wp.com/kuronime.sbs/wp-content/uploads/naruto.jpg" />
        <h2>Naruto</h2>
      </a>
    </article>
  `;
  const parsedKuro = parseKuronimeHtmlCards(kuroHtml, ['action']);
  assert.equal(parsedKuro.length, 1);
  assert.equal(parsedKuro[0].slug, 'kuro-naruto-kecil');
});

test('normalizeCanonicalAnimeKey, sanitizeSlugFilename, and buildDetailPayload produce valid CDN shapes', () => {
  assert.equal(normalizeCanonicalAnimeKey('Demon Slayer: Kimetsu no Yaiba'), 'kimetsu no yaiba');
  assert.equal(sanitizeSlugFilename('One Piece / Sub Indo!'), 'one-piece-sub-indo');
  const detail = buildDetailPayload({
    slug: 'solo-leveling',
    title: 'Solo Leveling',
    coverUrl: '/covers/solo-leveling.webp',
    backdropUrl: '/covers/solo-leveling.webp',
    genres: ['Action', 'Fantasy']
  });
  assert.equal(detail.episodes.length, 1);
  assert.equal(detail.coverUrl, '/covers/solo-leveling.webp');
});

test('strict cross-source duplicate prevention handles quotes, Season 1, Roman numerals, and kuro- Sokuja slugs', () => {
  assert.equal(isRealKuronimeSlug('kuro-no-shoukanshi-subtitle-indonesia'), false);
  assert.equal(isRealKuronimeSlug('kuro-naruto-kecil'), true);
  assert.equal(isRealKuronimeSlug('kuro-ep-naruto-1'), true);

  assert.equal(cleanAnimeTitle('"Oshi no Ko"'), 'Oshi no Ko');

  const sokuja = [
    { slug: 'oshi-no-ko-subtitle-indonesia', title: '"Oshi no Ko"', coverUrl: 'https://sokuja/onk.jpg', genres: ['Drama'] },
    { slug: 'ao-no-exorcist-season-1-subtitle-indonesia', title: 'Ao no Exorcist Season 1', coverUrl: 'https://sokuja/ane1.jpg', genres: ['Action'] },
    { slug: 'tensei-shitara-ken-deshita-ii-subtitle-indonesia', title: 'Tensei shitara Ken deshita II', coverUrl: 'https://sokuja/ken2.jpg', genres: ['Action'] },
    { slug: 'bleach-tybw-2-subtitle-indonesia', title: 'Bleach: Sennen Kessen-hen: Ketsubetsu-tan part 2', coverUrl: 'https://sokuja/bl2.jpg', genres: ['Action'] },
    { slug: 'haikyuu-subtitle-indonesia', title: 'Haikyuu!!', coverUrl: 'https://sokuja/hq1.jpg', genres: ['Sports'] }
  ];

  const kuronime = [
    { slug: 'kuro-oshi-no-ko', title: 'Oshi no Ko', coverUrl: 'https://kuro/onk.jpg', genres: ['Drama'] },
    { slug: 'kuro-ao-no-exorcist', title: 'Ao no Exorcist', coverUrl: 'https://kuro/ane.jpg', genres: ['Action'] },
    { slug: 'kuro-tensei-shitara-ken-deshita-season-2', title: 'Tensei shitara Ken deshita Season 2', coverUrl: 'https://kuro/ken2.jpg', genres: ['Action'] },
    { slug: 'kuro-bleach-sennen-kessen-hen-part-2', title: 'Bleach: Sennen Kessen-hen Part 2', coverUrl: 'https://kuro/bl2.jpg', genres: ['Action'] },
    { slug: 'kuro-haikyuu-season-2', title: 'Haikyuu!! Season 2', coverUrl: 'https://kuro/hq2.jpg', genres: ['Sports'] },
    { slug: 'kuro-haikyuu-season-3', title: 'Haikyuu!! Season 3', coverUrl: 'https://kuro/hq3.jpg', genres: ['Sports'] }
  ];

  const merged = cleanMergedCatalog(sokuja, kuronime);
  // 5 Sokuja items + only 2 unique Kuronime items (Haikyuu S2 and Haikyuu S3) = 7 total
  assert.equal(merged.length, 7);
  assert.equal(merged.some((a) => a.slug === 'kuro-oshi-no-ko'), false);
  assert.equal(merged.some((a) => a.slug === 'kuro-ao-no-exorcist'), false);
  assert.equal(merged.some((a) => a.slug === 'kuro-tensei-shitara-ken-deshita-season-2'), false);
  assert.equal(merged.some((a) => a.slug === 'kuro-bleach-sennen-kessen-hen-part-2'), false);
  assert.equal(merged.some((a) => a.slug === 'kuro-haikyuu-season-2'), true);
  assert.equal(merged.some((a) => a.slug === 'kuro-haikyuu-season-3'), true);
});

test('kuronime-catalog.json verified seed contains 2000+ unique entries and 300+ Action titles', async () => {
  const raw = JSON.parse(await fs.readFile(new URL('./kuronime-catalog.json', import.meta.url), 'utf8'));
  assert.ok(Array.isArray(raw));
  assert.ok(raw.length >= 2000, `Expected >= 2000 seed items, got ${raw.length}`);
  const actionCount = raw.filter((item) => Array.isArray(item.genres) && item.genres.some((g) => g.toLowerCase() === 'action')).length;
  assert.ok(actionCount >= 300, `Expected >= 300 Action items, got ${actionCount}`);
  const keys = new Set(raw.map((item) => normalizeCanonicalAnimeKey(item.title, item.slug)));
  assert.equal(keys.size, raw.length, 'Seed catalog must contain zero canonical duplicates');
});

test('parseKuronimeDetailEpisodesFromHtml extracts full episode lists from nested eplister/epl-num/relative HTML and cards keep totalEpisodes', () => {
  const html = `
    <article>
      <div class="epcheck">
        <div class="bixbox bxcl">
          <div class="eplister">
            ${Array.from({ length: 12 }, (_, idx) => {
              const ep = 12 - idx;
              return `<a href="/nonton-a-channel-episode-${ep}/"><div class="epl-num">${ep}</div><div class="epl-title">A-Channel</div></a>`;
            }).join('\n')}
          </div>
        </div>
      </div>
      <div class="bixbox">
        <a href="https://kuronime.sbs/nonton-other-anime-episode-99/">Episode 99</a>
      </div>
    </article>
  `;
  const episodes = parseKuronimeDetailEpisodesFromHtml(html, 'a-channel');
  assert.deepEqual(episodes.map((e) => e.number), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);

  const cardHtml = `
    <article class="bs">
      <a href="https://kuronime.sbs/anime/a-channel/" title="A-Channel">
        <img src="https://kuronime.sbs/wp-content/uploads/a-channel.jpg" />
        <span class="epx">Episode 12</span>
        <h2>A-Channel</h2>
      </a>
    </article>
  `;
  const cards = parseKuronimeHtmlCards(cardHtml);
  assert.equal(cards.length, 1);
  assert.equal(cards[0].totalEpisodes, 12);
});

test('Supabase row builders map full metadata, filter synthetic 1-ep TV stubs, and parse Kuronime info metadata', () => {
  const kuroDetailHtml = `
    <h1 class="entry-title">Nonton A-Channel Sub Indo</h1>
    <div class="infox">
      <div class="spe">
        <span><b>Studio:</b> Studio Gokumi</span>
        <span><b>Rating:</b> 7.12</span>
        <span><b>Tipe:</b> TV</span>
        <span><b>Status:</b> Completed</span>
        <span><b>Dirilis:</b> 2011</span>
      </div>
      <div class="genxed"><a href="/genres/comedy/">Comedy</a><a href="/genres/slice-of-life/">Slice of Life</a></div>
    </div>
    <div class="entry-content"><p>Kisah kehidupan sekolah Run, Tooru, Yuuko, dan Nagi.</p></div>
  `;
  const meta = parseKuronimeDetailMetadataFromHtml(kuroDetailHtml);
  assert.equal(meta.studio, 'Studio Gokumi');
  assert.equal(meta.rating, '7.1');
  assert.equal(meta.status, 'Completed');
  assert.equal(meta.releaseYear, '2011');
  assert.deepEqual(meta.genres, ['Comedy', 'Slice of Life']);

  const anime = {
    slug: 'kuro-a-channel',
    title: 'A-Channel',
    coverUrl: '/covers/kuro-a-channel.webp',
    backdropUrl: '/covers/kuro-a-channel.webp',
    genres: ['Comedy', 'Slice of Life']
  };
  const verifiedDetail = buildDetailPayload(anime, {
    ...meta,
    episodes: [
      { slug: 'kuro-ep-a-channel-episode-1', title: 'Episode 1', number: 1 },
      { slug: 'kuro-ep-a-channel-episode-2', title: 'Episode 2', number: 2 }
    ]
  });
  const row = buildSupabaseAnimeRow(anime, verifiedDetail, {
    cdnBaseUrl: 'https://kyounime-backend.pages.dev',
    isPopular: true,
    homeRank: 1002
  });
  assert.equal(row.source, 'kuronime');
  assert.equal(row.cover_url, 'https://kyounime-backend.pages.dev/covers/kuro-a-channel.webp');
  assert.deepEqual(row.genre_slugs, ['comedy', 'slice-of-life']);
  assert.equal(row.total_episodes, 2);
  assert.equal(row.is_popular, true);

  const epRows = buildSupabaseEpisodeRows(anime.slug, verifiedDetail);
  assert.equal(epRows.length, 2);
  assert.equal(epRows[1].anime_slug, 'kuro-a-channel');

  // Synthetic 1-episode fallback on TV series must NOT produce anime_episodes rows
  const syntheticStub = buildDetailPayload(anime, { episodes: [] });
  assert.equal(syntheticStub.hasVerifiedEpisodes, false);
  assert.deepEqual(buildSupabaseEpisodeRows(anime.slug, syntheticStub), []);

  // Poisoned cached detail detection (A-Channel kuro-ep-movies / shifted episode-1 -> 23)
  assert.equal(isPoisonedKuronimeEpisodeSlug('kuro-ep-movies'), true);
  assert.equal(isPoisonedKuronimeEpisodeSlug('kuro-ep-nonton-a-channel-episode-1'), false);
  assert.equal(
    isCachedDetailPoisoned({
      slug: 'kuro-a-channel',
      title: 'A-Channel',
      type: 'TV',
      hasVerifiedEpisodes: true,
      episodes: [
        { slug: 'kuro-ep-nonton-a-channel-episode-2', number: 1 },
        { slug: 'kuro-ep-movies', number: 12 },
        { slug: 'kuro-ep-nonton-a-channel-episode-1', number: 23 }
      ]
    }),
    true
  );
  assert.equal(
    isCachedDetailPoisoned({
      slug: 'kuro-a-channel',
      title: 'A-Channel',
      type: 'TV',
      hasVerifiedEpisodes: true,
      synopsis: 'Kisah sehari-hari Run, Tooru, Yuuko, dan Nagi di SMA.',
      episodes: [
        { slug: 'kuro-ep-nonton-a-channel-episode-1', number: 1 },
        { slug: 'kuro-ep-nonton-a-channel-episode-2', number: 2 }
      ]
    }),
    false
  );
});

test('parseKaerunimeRscHome preserves hotAnime trending order and home movie ratings', () => {
  const payload = JSON.stringify({
    featuredList: [
      { slug: 'zenshuu-subtitle-indonesia', title: 'Zenshuu', poster: 'https://x6.sokuja.uk/z.jpg', rating: '7.7' },
      { slug: 'ao-ashi-subtitle-indonesia', title: 'Ao Ashi', poster: 'https://x6.sokuja.uk/a.jpg', rating: '8.2' }
    ],
    latest: [
      { slug: 'dragon-ball-super-beerus-subtitle-indonesia', title: 'Dragon Ball Super: Beerus', poster: 'https://x6.sokuja.uk/db.jpg', score: '8.2' }
    ],
    hotAnime: [
      { slug: 'solo-leveling-subtitle-indonesia', title: 'Solo Leveling', poster: 'https://x6.sokuja.uk/sl.jpg', score: '8.7' },
      { slug: 'mushoku-tensei-s3-subtitle-indonesia', title: 'Mushoku Tensei S3', poster: 'https://x6.sokuja.uk/mt.jpg', score: '8.8' }
    ],
    completedAnime: [
      { slug: '2-5-jigen-no-ririsa-subtitle-indonesia', title: '2.5-jigen no Ririsa', poster: 'https://x6.sokuja.uk/r.jpg', score: '7.1' }
    ],
    moviesAnime: [
      { slug: 'chainsaw-man-movie-reze-hen-subtitle-indonesia', title: 'Chainsaw Man Movie', poster: 'https://x6.sokuja.uk/csm.jpg', score: '9.2', type: 'Movie' }
    ],
    initialSchedule: {}
  });
  const escaped = JSON.stringify(payload).slice(1, -1);
  const html = `<script>self.__next_f.push([1,"${escaped}"])</script>`;
  const parsed = parseKaerunimeRscHome(html);
  assert.ok(parsed);
  assert.deepEqual(
    parsed.popular.map((item) => item.slug),
    [
      'solo-leveling-subtitle-indonesia',
      'mushoku-tensei-s3-subtitle-indonesia',
      'zenshuu-subtitle-indonesia',
      'ao-ashi-subtitle-indonesia',
      'dragon-ball-super-beerus-subtitle-indonesia'
    ]
  );
  assert.equal(parsed.ongoing[0].rating, '8.2');
  assert.equal(parsed.movies[0].rating, '9.2');
});

