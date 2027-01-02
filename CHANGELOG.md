# Changelog

All notable changes to this project will be documented in this file. Version bumps, tags, and GitHub Releases are automated with [Release Please](https://github.com/googleapis/release-please) from [Conventional Commits](https://www.conventionalcommits.org/) merged to `main`.

## [1.3.0](https://github.com/Juuro/Concertivity/compare/concertivity-v1.2.0...concertivity-v1.3.0) (2027-01-02)


### Features

* **admin:** add resend verification email for unverified users ([#291](https://github.com/Juuro/Concertivity/issues/291)) ([bf087fd](https://github.com/Juuro/Concertivity/commit/bf087fd8e206461b6d5a49d54065a8173e11a8a0))
* **admin:** list bands without genres instead of without Last.fm ([a6171a8](https://github.com/Juuro/Concertivity/commit/a6171a8953646d5dc94790ba7ddf9b21d3e7306c)), closes [#439](https://github.com/Juuro/Concertivity/issues/439)
* **admin:** show user registration states on users page ([#289](https://github.com/Juuro/Concertivity/issues/289)) ([e962af7](https://github.com/Juuro/Concertivity/commit/e962af730fb2429ccbfa48fb6eeb4b05ca42836d))
* **bands:** fill empty genres from Wikidata ([162a76e](https://github.com/Juuro/Concertivity/commit/162a76ed8c9550e4ca7fac3b74cac4dd7302359b)), closes [#439](https://github.com/Juuro/Concertivity/issues/439)
* **bands:** use MusicBrainz alone for suggestions and name checks ([8493e33](https://github.com/Juuro/Concertivity/commit/8493e3301354105aae2026d60ac5e349889c8591)), closes [#439](https://github.com/Juuro/Concertivity/issues/439)
* **concerts:** add AI-assisted concert memory search ([#288](https://github.com/Juuro/Concertivity/issues/288)) ([ce4b0d6](https://github.com/Juuro/Concertivity/commit/ce4b0d63410f8adccc9c7c431dd978d870c5773e))
* **concerts:** log ai search no-results to sentry ([#293](https://github.com/Juuro/Concertivity/issues/293)) ([4ba0a7a](https://github.com/Juuro/Concertivity/commit/4ba0a7af2afe3bbefff58995202f82345b30e1a7))
* **export:** include feedback and remaining profile fields in user data export ([#448](https://github.com/Juuro/Concertivity/issues/448)) ([ec6ff06](https://github.com/Juuro/Concertivity/commit/ec6ff06f776b98e2b7c993980b72859d55f4face))
* Generative Engine Optimization (GEO) ([#463](https://github.com/Juuro/Concertivity/issues/463)) ([419372d](https://github.com/Juuro/Concertivity/commit/419372d1e733c5969f70c9c41385d570450e8a1a))
* integrate Paddle (sandbox) for subscription management and billing ([#287](https://github.com/Juuro/Concertivity/issues/287)) ([b2e8ede](https://github.com/Juuro/Concertivity/commit/b2e8ede607c643841ea82a6b9665d9149e82d4e6))
* **security:** rate limit unlimited routes and sign-in ([#454](https://github.com/Juuro/Concertivity/issues/454)) ([#464](https://github.com/Juuro/Concertivity/issues/464)) ([a79ec1d](https://github.com/Juuro/Concertivity/commit/a79ec1daaa4527585f7b8460ef221f6323eaf21a))
* **security:** shared rate-limit store and enforceRateLimit helper ([#453](https://github.com/Juuro/Concertivity/issues/453)) ([#457](https://github.com/Juuro/Concertivity/issues/457)) ([f86a7bc](https://github.com/Juuro/Concertivity/commit/f86a7bc4edb199f6b041114042930f74a72701fb))
* **security:** spec and runbook for edge rate-limit baseline on /api/* ([#452](https://github.com/Juuro/Concertivity/issues/452)) ([#455](https://github.com/Juuro/Concertivity/issues/455)) ([d9bf6cd](https://github.com/Juuro/Concertivity/commit/d9bf6cdb145f66f365e334b4691b0151ae60ced2))
* **seo:** add GEO guide pages and metadata fixes ([#468](https://github.com/Juuro/Concertivity/issues/468)) ([119c381](https://github.com/Juuro/Concertivity/commit/119c381c034455aa89bbffd8bbe540fe13428a90))


### Bug Fixes

* **account:** delete concerts without attendees on account deletion ([#493](https://github.com/Juuro/Concertivity/issues/493)) ([c7aa4b3](https://github.com/Juuro/Concertivity/commit/c7aa4b31eff1ddc980ab5cd3ec892b7b16964c7b))
* **ai-search:** avoid wrong city when geocoding setlist venues ([#304](https://github.com/Juuro/Concertivity/issues/304)) ([2c745eb](https://github.com/Juuro/Concertivity/commit/2c745eb56da761bb488ce069cfa3452f8364a1f2))
* **api:** bound admin id lists and cover the admin handlers ([b3be058](https://github.com/Juuro/Concertivity/commit/b3be058ddb0009aada7f311c295ce8a89b4df6ae))
* **api:** match slug limits to generated slugs and cap band links ([29d2851](https://github.com/Juuro/Concertivity/commit/29d28517d1f342fe5f777bcd45ce4094c156a191))
* **api:** only let attendees read a concert ([#472](https://github.com/Juuro/Concertivity/issues/472)) ([76ea079](https://github.com/Juuro/Concertivity/commit/76ea0797064f5568a5ad813403d9b9b56349f648))
* **api:** refuse blank band genres ([09a7f03](https://github.com/Juuro/Concertivity/commit/09a7f038d29bbfd28cfccee631ff2b72981d0b38))
* **api:** validate input on the remaining API routes ([fcebb20](https://github.com/Juuro/Concertivity/commit/fcebb20aec119c1a547af96674c3e608b9a4c24e))
* **api:** validate input on the remaining API routes ([3321f15](https://github.com/Juuro/Concertivity/commit/3321f1538a551a035d94e5397526f450fcdf1741)), closes [#389](https://github.com/Juuro/Concertivity/issues/389)
* **auth:** add session.impersonatedBy for Better Auth admin plugin ([#438](https://github.com/Juuro/Concertivity/issues/438)) ([548c120](https://github.com/Juuro/Concertivity/commit/548c1204628e2d2436732c3b2615be4d85162cf5))
* **auth:** close races between bans and respect scheduled pauses ([832eba6](https://github.com/Juuro/Concertivity/commit/832eba6d8dd6b3baf6485845715b5d48923eef89))
* **auth:** end impersonated sessions of a banned admin ([53118b8](https://github.com/Juuro/Concertivity/commit/53118b8f8a7ee547d0ce4a2e1b1569fdad2e53e8))
* **auth:** enforce user bans in API routes and revoke sessions ([cb4fc77](https://github.com/Juuro/Concertivity/commit/cb4fc777d6a4777956b853e0f97d6971e2a7de79))
* **auth:** enforce user bans in API routes and revoke sessions ([6a112d4](https://github.com/Juuro/Concertivity/commit/6a112d4aa8348e9b14451da398fd1536042649f9)), closes [#383](https://github.com/Juuro/Concertivity/issues/383)
* **auth:** handle getSession failures on server-rendered pages ([#298](https://github.com/Juuro/Concertivity/issues/298)) ([a83cb9c](https://github.com/Juuro/Concertivity/commit/a83cb9c840993e2475796bf32072c1f4b7a5809c))
* **auth:** keep a ban from being outlasted through cached sessions ([74eb6d8](https://github.com/Juuro/Concertivity/commit/74eb6d826a743507bcae2388e1d8ab798d2b9ab9))
* **auth:** keep newer bans on unban and recognise late cancellations ([1bd6272](https://github.com/Juuro/Concertivity/commit/1bd62720a888c0a3eeadcc6e96a111b57da2ddd4))
* **auth:** refuse banned callers on the sign-in system's admin routes ([ea89199](https://github.com/Juuro/Concertivity/commit/ea89199f6b8c54af4d60e0afc965e31883e326e2))
* **band-search:** don't cache failed suggestion lookups, retry 503 once, flag outages ([#441](https://github.com/Juuro/Concertivity/issues/441)) ([680bc05](https://github.com/Juuro/Concertivity/commit/680bc05b8324d6a458b33b6ae6caf7681568ab79))
* **bands:** allow only admins to start a band enrichment ([#487](https://github.com/Juuro/Concertivity/issues/487)) ([42cd289](https://github.com/Juuro/Concertivity/commit/42cd289004b2c26b47854300a7e63d894db2da78))
* **bands:** do not report a failed name check as not found ([2ec5b12](https://github.com/Juuro/Concertivity/commit/2ec5b12a9bca74ef353dd5c2d0587c4abb4e3af8))
* **bands:** give every band name its own slug ([#486](https://github.com/Juuro/Concertivity/issues/486)) ([d54cb02](https://github.com/Juuro/Concertivity/commit/d54cb02b73a56ea4aa7bb1482aebc08b2770d9ce))
* **bands:** match punctuation variants and bound the name check ([59e049b](https://github.com/Juuro/Concertivity/commit/59e049b00a58fb8db5a07708edc437ee8b068ae0))
* **bands:** respect ENABLE_MUSICBRAINZ in the name check ([ef2ef35](https://github.com/Juuro/Concertivity/commit/ef2ef353aec132da621056353df63d001488028e))
* **bands:** retry a MusicBrainz 503 before pausing lookups ([ef85bef](https://github.com/Juuro/Concertivity/commit/ef85befbba2aaffe79d2ade5f2a023f88cac193a))
* **bands:** validate artist lookups and queue the name check ([d40fa78](https://github.com/Juuro/Concertivity/commit/d40fa78dc055d09ec6f30f7a2f7647ba13bf5ce9))
* **concert-card:** improve future badge ([#335](https://github.com/Juuro/Concertivity/issues/335)) ([ee271be](https://github.com/Juuro/Concertivity/commit/ee271be8f3a77cc11836315cfadfb804514c2327))
* **concerts:** accept repeated bands and keep HTTP out of the service layer ([800d9f5](https://github.com/Juuro/Concertivity/commit/800d9f55398e3c70911ed5f5f1d18864e639b0eb)), closes [#473](https://github.com/Juuro/Concertivity/issues/473)
* **concerts:** bound numeric input and fork when somebody joins mid-edit ([2e1121b](https://github.com/Juuro/Concertivity/commit/2e1121b2ab48fa31e95434f4d671e8b7d934ac68))
* **concerts:** validate concert writes and make band updates atomic ([42be8e9](https://github.com/Juuro/Concertivity/commit/42be8e917735e700c4656e83ba3367b0733aa4d0))
* **concerts:** validate concert writes and make band updates atomic ([5194def](https://github.com/Juuro/Concertivity/commit/5194def8dc7561bd148c0c451b6e757b37bda230))
* **deps:** resolve all open dependabot alerts ([#342](https://github.com/Juuro/Concertivity/issues/342)) ([c55576d](https://github.com/Juuro/Concertivity/commit/c55576df9fd042d27fd490bf2ed7b56bfe4582cf))
* **deps:** resolve open dependabot alerts ([#364](https://github.com/Juuro/Concertivity/issues/364)) ([7766b39](https://github.com/Juuro/Concertivity/commit/7766b392a1d5c7404dd689b67c3d8659d6c13bf0))
* **images:** allow thumbnails from thumb.wikimedia.org ([0e12009](https://github.com/Juuro/Concertivity/commit/0e12009b08431076192d862764268a7aed3fbc9f))
* **prisma:** read database url at runtime on next 16 builds ([#300](https://github.com/Juuro/Concertivity/issues/300)) ([87652ad](https://github.com/Juuro/Concertivity/commit/87652ad05bb34118017377d670bcfb6e56d65482))
* **prisma:** resolve migration drift for venue trigram index and feedback updatedAt ([#449](https://github.com/Juuro/Concertivity/issues/449)) ([e601164](https://github.com/Juuro/Concertivity/commit/e6011649ccfa7f59341ab1be80016bfbb1cbe7f6))
* **prisma:** route serverless runtime through Accelerate, fix DB connection ([#303](https://github.com/Juuro/Concertivity/issues/303)) ([2614f52](https://github.com/Juuro/Concertivity/commit/2614f52f8ba091a76ae43c0244d550f173c78beb))
* **privacy:** apply public profile privacy to the server-rendered page ([#465](https://github.com/Juuro/Concertivity/issues/465)) ([33dd570](https://github.com/Juuro/Concertivity/commit/33dd5709961f706f9020afc7295fb18c78b6ab1f))
* **privacy:** enforce public profile privacy on every GET /api/concerts path ([#451](https://github.com/Juuro/Concertivity/issues/451)) ([ad35b7f](https://github.com/Juuro/Concertivity/commit/ad35b7fa134b5bbbc967c85efb327f73a96bbdd5))
* **privacy:** record Sentry session replay only on error ([#445](https://github.com/Juuro/Concertivity/issues/445)) ([b05d89a](https://github.com/Juuro/Concertivity/commit/b05d89a44a34232356b03df40a87b93cd340df1c))
* **profile:** keep omitted fields on profile updates ([#498](https://github.com/Juuro/Concertivity/issues/498)) ([15e9444](https://github.com/Juuro/Concertivity/commit/15e94441e566e4cbc4222a88aa4dbfa6cbc0a653)), closes [#384](https://github.com/Juuro/Concertivity/issues/384)
* **repo:** stop tracking auto-generated next-env.d.ts ([#309](https://github.com/Juuro/Concertivity/issues/309)) ([af25c87](https://github.com/Juuro/Concertivity/commit/af25c878e46212196e971c91bc71bd49b07c5df9))
* resolve dependabot and code scanning alerts ([#365](https://github.com/Juuro/Concertivity/issues/365)) ([f9fc315](https://github.com/Juuro/Concertivity/commit/f9fc3157191834132b81b84057e2919d87e0b6e0))
* **test:** restore typecheck compatibility ([#336](https://github.com/Juuro/Concertivity/issues/336)) ([3252669](https://github.com/Juuro/Concertivity/commit/3252669c80c8838f6faae7200ea90582ead1f7b9))


### Performance Improvements

* **bands:** look up each artist once per enrichment ([8beef6a](https://github.com/Juuro/Concertivity/commit/8beef6abc5eafe56866c938c66f6f8b9cf18d01b))

## [1.2.0](https://github.com/Juuro/Concertivity/compare/concertivity-v1.1.0...concertivity-v1.2.0) (2026-05-11)


### Features

* add multi-tenancy with Better Auth and Prisma ([#157](https://github.com/Juuro/Concertivity/issues/157)) ([f96bd2c](https://github.com/Juuro/Concertivity/commit/f96bd2c081fe3bf228cd0dfe9bca6b41725f853d))
* Add standard-version. ([0d36e1e](https://github.com/Juuro/Concertivity/commit/0d36e1e0faead3c460e68ebadbb8f425b429f7e8))
* band page ([a911ceb](https://github.com/Juuro/Concertivity/commit/a911ceb085fc5ef05442e6bf316eeee5443b6f46))
* city statistics ([#129](https://github.com/Juuro/Concertivity/issues/129)) ([4afe5e4](https://github.com/Juuro/Concertivity/commit/4afe5e4de3c19cb14585bb4aa13a6bae440d5fd7))
* concert count component ([7ff256b](https://github.com/Juuro/Concertivity/commit/7ff256b0b3be024ccbae5a7454f9e171d3543a59))
* filter view for years ([#65](https://github.com/Juuro/Concertivity/issues/65)) ([48f0649](https://github.com/Juuro/Concertivity/commit/48f06499a9679cdc37176ee64621b335e5b1609d))
* Get that image right. ([354c8f5](https://github.com/Juuro/Concertivity/commit/354c8f5884cd41dcc96adfb4118642ea36345285))
* integrate Photon reverse geocoding and update environment configuration ([#153](https://github.com/Juuro/Concertivity/issues/153)) ([451f4bc](https://github.com/Juuro/Concertivity/commit/451f4bc473c074246561c487e6fddac7087c5e28))
* **map:** Leaflet map & support bands ([c960497](https://github.com/Juuro/Concertivity/commit/c960497d099da1e9dbf5c24a37208d91347e0769))
* **map:** Leaflet map & support bands ([76e8725](https://github.com/Juuro/Concertivity/commit/76e8725e371aa6c3f67e0a8fa439964bfaafe1c9))
* Maps ([c96ea00](https://github.com/Juuro/Concertivity/commit/c96ea00e389d3b5b1b6bfef61922ff1b0684237f))
* re-enable last.fm during build ([#152](https://github.com/Juuro/Concertivity/issues/152)) ([7f72420](https://github.com/Juuro/Concertivity/commit/7f72420c2634533610de102765d692fb6b7c9c6f))
* statistics widget ([#44](https://github.com/Juuro/Concertivity/issues/44)) ([87571fb](https://github.com/Juuro/Concertivity/commit/87571fb78ae888f44738d0acf3a1880450bdc17d))
* Styling. Without Bootstrap. ([ab478aa](https://github.com/Juuro/Concertivity/commit/ab478aac14c520d55ec5522e2aa0c1ddfc110e64))
* Typescript ([#151](https://github.com/Juuro/Concertivity/issues/151)) ([9446bba](https://github.com/Juuro/Concertivity/commit/9446bba85fd3e8f6e2abd9286f56ac34d4fda9e7))
* Use openstage geocoder from personal GitHub repository. ([77a0cd3](https://github.com/Juuro/Concertivity/commit/77a0cd39d962ec2b4952f452c50988353ae43482))


### Bug Fixes

* badge ([573b70b](https://github.com/Juuro/Concertivity/commit/573b70b1ca6fac9e37613b1a9a7da32fc79794bf))
* band page title ([#37](https://github.com/Juuro/Concertivity/issues/37)) ([40ec81f](https://github.com/Juuro/Concertivity/commit/40ec81f245200db85882871165cd49ab5ce66fdb))
* category headline not centered ([#66](https://github.com/Juuro/Concertivity/issues/66)) ([d1a3155](https://github.com/Juuro/Concertivity/commit/d1a3155f91f864f3fbce7b0fca513a17449face9))
* claude-code-review.yml ([#235](https://github.com/Juuro/Concertivity/issues/235)) ([a43e4b4](https://github.com/Juuro/Concertivity/commit/a43e4b473ba762c055612b0d48aa5d08c54bd1e9))
* concert card heading too high ([#67](https://github.com/Juuro/Concertivity/issues/67)) ([2f675ed](https://github.com/Juuro/Concertivity/commit/2f675edb701480e13c2909592abd02a7ae7614b6))
* Don't checkin yarn.lock. ([ed7a832](https://github.com/Juuro/Concertivity/commit/ed7a83217a453381a35ac340701065a4fadf0384))
* enhance Content Security Policy in proxy for PostHog integration ([d59348f](https://github.com/Juuro/Concertivity/commit/d59348f56ac1613a98147d2b86df837ec5ae9b8e))
* false stats ([#113](https://github.com/Juuro/Concertivity/issues/113)) ([0947840](https://github.com/Juuro/Concertivity/commit/0947840835380b32cdac3ed1b13c95d667666eff))
* map icon anchor ([#117](https://github.com/Juuro/Concertivity/issues/117)) ([fcd8986](https://github.com/Juuro/Concertivity/commit/fcd8986d22ab704eccaa2f24a7a6f0a3e6e01a20))
* migration to Next.js ([50c50f3](https://github.com/Juuro/Concertivity/commit/50c50f36c1243f30599ac5f24699a63188871fb5))
* mobile views ([190abaa](https://github.com/Juuro/Concertivity/commit/190abaa4a8306fff580fb8b79fdbf5e021b5ac82))
* mobile views ([a9b934d](https://github.com/Juuro/Concertivity/commit/a9b934d026b4d53fc07781b2a4bfb436935719af))
* stats widget column width ([#60](https://github.com/Juuro/Concertivity/issues/60)) ([62ec340](https://github.com/Juuro/Concertivity/commit/62ec340fe8c038aa06ea03f97893b22f879e5570))
* update pull request permissions to write in Claude Code Review workflow ([74f8b4c](https://github.com/Juuro/Concertivity/commit/74f8b4cf4f4a797d614fac4de0af674bac10c9ef))
* update TicketmasterVenueSchema to handle optional city name ([2d7744c](https://github.com/Juuro/Concertivity/commit/2d7744c0e0100c689bc43d16886573ac00ff145d))
* use mock data only optionally ([#118](https://github.com/Juuro/Concertivity/issues/118)) ([e83ca3d](https://github.com/Juuro/Concertivity/commit/e83ca3d87cebf70b56add0b2da56786848bb9b4c))
* wide on mobile ([#41](https://github.com/Juuro/Concertivity/issues/41)) ([9c90ddb](https://github.com/Juuro/Concertivity/commit/9c90ddbbda56f25e9bfb17a0f17124ccb16e023b))
* word break ([#109](https://github.com/Juuro/Concertivity/issues/109)) ([8cb0f4d](https://github.com/Juuro/Concertivity/commit/8cb0f4db6339ef0fe4e890cd5d9eb4c5c493c670))

## [Unreleased]

Changes since the last release are described by commit messages on `main` until the next Release Please release PR is merged.

## [1.0.0](https://github.com/Juuro/Concertivity/compare/v0.3.0...v1.0.0) (2022-12-03)


### Features

* band page ([a911ceb](https://github.com/Juuro/Concertivity/commit/a911ceb085fc5ef05442e6bf316eeee5443b6f46))
* concert count component ([7ff256b](https://github.com/Juuro/Concertivity/commit/7ff256b0b3be024ccbae5a7454f9e171d3543a59))
* geacoding without gatsby plugin ([7ccea63](https://github.com/Juuro/Concertivity/commit/7ccea63ed96baf4cc352a2fad698153b826504e1))
* Get that image right. ([354c8f5](https://github.com/Juuro/Concertivity/commit/354c8f5884cd41dcc96adfb4118642ea36345285))
* **map:** Leaflet map & support bands ([76e8725](https://github.com/Juuro/Concertivity/commit/76e8725e371aa6c3f67e0a8fa439964bfaafe1c9))


### Bug Fixes

* badge ([573b70b](https://github.com/Juuro/Concertivity/commit/573b70b1ca6fac9e37613b1a9a7da32fc79794bf))
* band page title ([#37](https://github.com/Juuro/Concertivity/issues/37)) ([40ec81f](https://github.com/Juuro/Concertivity/commit/40ec81f245200db85882871165cd49ab5ce66fdb))
* mobile views ([a9b934d](https://github.com/Juuro/Concertivity/commit/a9b934d026b4d53fc07781b2a4bfb436935719af))
* prettier ([468e0d1](https://github.com/Juuro/Concertivity/commit/468e0d1d06d793e3e28dc2db80d6371a86ea418f))
* upgrade prettier ([2aa04c8](https://github.com/Juuro/Concertivity/commit/2aa04c86272547b1d03998904e404491410f74f4))

## [0.3.0](https://github.com/Juuro/Concertivity/compare/v0.2.0...v0.3.0) (2019-06-15)

### Features

- Styling. Without Bootstrap. ([ab478aa](https://github.com/Juuro/Concertivity/commit/ab478aa))

## [0.2.0](https://github.com/Juuro/Concertivity/compare/v0.1.0...v0.2.0) (2019-06-14)

### Bug Fixes

- Don't checkin yarn.lock. ([ed7a832](https://github.com/Juuro/Concertivity/commit/ed7a832))

### Features

- Add standard-version. ([0d36e1e](https://github.com/Juuro/Concertivity/commit/0d36e1e))
- Use openstage geocoder from personal GitHub repository. ([77a0cd3](https://github.com/Juuro/Concertivity/commit/77a0cd3))

## 0.1.0 (2019-06-14)
