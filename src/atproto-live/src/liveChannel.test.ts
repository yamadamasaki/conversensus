import { afterEach, describe, expect, test } from 'bun:test';
import { encode, Tagged } from 'cborg';
import type { FirehoseCommit } from './firehose';
import {
  createHeavyPdsMemory,
  LiveChannel,
  type LiveChannelDeps,
  type LiveHint,
  type SocketHandlers,
} from './liveChannel';

const PDS = 'https://pds.example';
/** 合図を出す collection (使う側が決めるもの。試験では 1 つ) */
const HINTED = 'com.example.doc';

/** 試験の合図の鍵: `HINTED` の書き込みの rkey の `:` より前 (使う側が決める作り方の例) */
function keysOf(commit: FirehoseCommit): string[] {
  return commit.paths
    .filter((p) => p.collection === HINTED)
    .map((p) => p.rkey.split(':')[0] ?? p.rkey);
}

/** 開いた socket。テストが知らせを手で出す */
type FakeSocket = { url: string; handlers: SocketHandlers; closed: boolean };

/** PDS が送る commit のフレーム */
function commitFrame(paths: string[]): ArrayBuffer {
  const cid = new Tagged(42, new Uint8Array([0, 1]));
  const bytes = new Uint8Array([
    ...encode({ op: 1, t: '#commit' }),
    ...encode({
      seq: 1,
      repo: 'did:plc:bob',
      ops: paths.map((path) => ({ action: 'create', path, cid })),
      blocks: new Uint8Array(),
    }),
  ]);
  return bytes.buffer;
}

const stops: Array<() => void> = [];
afterEach(() => {
  for (const stop of stops.splice(0)) stop();
});

function setup(
  initiallyActive = true,
  over: Partial<LiveChannelDeps<string>> = {},
) {
  const sockets: FakeSocket[] = [];
  let active = initiallyActive;
  let onActivity = () => {};
  const channel = new LiveChannel<string>({
    pdsUrls: [PDS],
    // テストごとに新しい控え (既定はタブに 1 つで、テストをまたいで残る)
    heavyPds: createHeavyPdsMemory(),
    keysOf,
    createSocket: (url, handlers) => {
      const socket: FakeSocket = { url, handlers, closed: false };
      sockets.push(socket);
      return {
        close: () => {
          socket.closed = true;
        },
      };
    },
    isActive: () => active,
    watchActivity: (onChange) => {
      onActivity = onChange;
      return () => {};
    },
    reconnectMinMs: 5,
    reconnectMaxMs: 20,
    ...over,
  });
  const hints: LiveHint<string>[] = [];
  channel.onHint((hint) => hints.push(hint));
  stops.push(channel.start());
  return {
    channel,
    sockets,
    hints,
    setActive: (next: boolean) => {
      active = next;
      onActivity();
    },
  };
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('LiveChannel (#252・#310)', () => {
  test('PDS の firehose に繋ぎ、繋がったら「取りこぼしたかもしれない」と知らせる', () => {
    const { channel, sockets, hints } = setup();
    expect(sockets.map((s) => s.url)).toEqual([
      'wss://pds.example/xrpc/com.atproto.sync.subscribeRepos',
    ]);
    expect(channel.isConnected()).toBe(false);
    sockets[0]?.handlers.onOpen();
    expect(channel.isConnected()).toBe(true);
    expect(hints).toEqual([{ key: null, pds: PDS }]);
  });

  test('使う側の keysOf が返した鍵を合図にする。同じ鍵が 1 つの commit に並んでも合図は 1 つ', () => {
    const { sockets, hints } = setup();
    sockets[0]?.handlers.onOpen();
    hints.length = 0;
    sockets[0]?.handlers.onMessage(
      commitFrame([
        `${HINTED}/doc1:1`,
        `${HINTED}/doc1:2`,
        `${HINTED}/doc2:1`,
        `app.bsky.feed.post/3l3qo2vutsw2b`,
      ]),
    );
    // 書いた repo も載せる (受ける側が、その repo だけを読み直せるように、#470)
    expect(hints).toEqual([
      { key: 'doc1', repo: 'did:plc:bob' },
      { key: 'doc2', repo: 'did:plc:bob' },
    ]);
  });

  test('鍵の無い commit (keysOf が空) では合図を出さない', () => {
    const { sockets, hints } = setup();
    sockets[0]?.handlers.onOpen();
    hints.length = 0;
    sockets[0]?.handlers.onMessage(commitFrame(['app.bsky.feed.post/x']));
    expect(hints).toEqual([]);
  });

  test('切れたら知らせ、間隔を延ばしながら繋ぎ直す', async () => {
    const { channel, sockets, hints } = setup();
    sockets[0]?.handlers.onOpen();
    hints.length = 0;
    sockets[0]?.handlers.onClose();
    expect(channel.isConnected()).toBe(false);
    expect(hints).toEqual([{ key: null, pds: PDS }]);

    await wait(10); // 最初の間隔 (5ms) の後に繋ぎ直す
    expect(sockets).toHaveLength(2);
    // 繋がらないまま切れたら、次は倍の間隔
    sockets[1]?.handlers.onClose();
    await wait(6);
    expect(sockets).toHaveLength(2);
    await wait(10);
    expect(sockets).toHaveLength(3);
  });

  test('繋がらないまま切れても、合図は出さない (繋がっていた間の延長が無いので)', () => {
    const { sockets, hints } = setup();
    sockets[0]?.handlers.onClose();
    expect(hints).toEqual([]);
  });

  test('背後に回る・オフラインになると切り、戻ると繋ぎ直す', () => {
    const { channel, sockets, hints, setActive } = setup();
    sockets[0]?.handlers.onOpen();
    hints.length = 0;

    setActive(false);
    expect(sockets[0]?.closed).toBe(true);
    expect(channel.isConnected()).toBe(false);
    expect(hints).toEqual([{ key: null, pds: PDS }]);

    setActive(true);
    expect(sockets).toHaveLength(2);
  });

  test('見ていない間に始めたら繋がず、見たときに繋ぐ', () => {
    const { sockets, setActive } = setup(false);
    expect(sockets).toHaveLength(0);
    setActive(true);
    expect(sockets).toHaveLength(1);
  });

  test('止めたら切り、繋ぎ直さない', async () => {
    const { sockets } = setup();
    sockets[0]?.handlers.onOpen();
    const stop = stops.pop();
    stop?.();
    expect(sockets[0]?.closed).toBe(true);
    // 切った後に届いた閉じた知らせでは、繋ぎ直さない
    sockets[0]?.handlers.onClose();
    await wait(10);
    expect(sockets).toHaveLength(1);
  });
});

const PDS2 = 'https://pds2.example';
const firehoseOf = (pds: string) =>
  `${pds.replace('https:', 'wss:')}/xrpc/com.atproto.sync.subscribeRepos`;

describe('繋ぐ先を替える (#342 R4)', () => {
  test('増えた PDS には繋ぎ、既にある接続は繋ぎ直さない', () => {
    const { channel, sockets } = setup();
    sockets[0]?.handlers.onOpen();
    channel.setPdsUrls([PDS, PDS2]);
    expect(sockets.map((s) => s.url)).toEqual([
      firehoseOf(PDS),
      firehoseOf(PDS2),
    ]);
    expect(sockets[0]?.closed).toBe(false);
  });

  test('無くなった PDS は切り、繋ぎ直さない', async () => {
    const { channel, sockets } = setup();
    channel.setPdsUrls([PDS, PDS2]);
    channel.setPdsUrls([PDS2]);
    expect(sockets[0]?.closed).toBe(true);
    sockets[0]?.handlers.onClose();
    await wait(10);
    expect(sockets).toHaveLength(2);
  });

  test('見ていない間に足した PDS は、見たときに繋ぐ', () => {
    const { channel, sockets, setActive } = setup(false);
    channel.setPdsUrls([PDS, PDS2]);
    expect(sockets).toHaveLength(0);
    setActive(true);
    expect(sockets).toHaveLength(2);
  });
});

describe('流れの太い PDS を落とす (#342 R4b, Q3)', () => {
  const LIMIT = 3;
  const noise = () => commitFrame(['app.bsky.feed.post/x']);

  function heavySetup() {
    let clock = 0;
    const heavyPds = createHeavyPdsMemory({ now: () => clock, ttlMs: 1000 });
    const world = setup(true, {
      pdsUrls: [PDS, PDS2],
      wastedFramesPerWindow: LIMIT,
      heavyPds,
      now: () => clock,
    });
    for (const s of world.sockets) s.handlers.onOpen();
    world.hints.length = 0;
    return {
      ...world,
      heavyPds,
      advance: (ms: number) => {
        clock += ms;
      },
    };
  }

  test('窓のうちに上限を超えて捨てたら、その PDS だけを切って知らせる', () => {
    const { channel, sockets, hints } = heavySetup();
    for (let i = 0; i < LIMIT; i++) sockets[0]?.handlers.onMessage(noise());
    expect(sockets[0]?.closed).toBe(false);
    sockets[0]?.handlers.onMessage(noise());
    expect(sockets[0]?.closed).toBe(true);
    expect(sockets[1]?.closed).toBe(false);
    // 落とした PDS からは合図が来ないので、すべてに繋がっているとは言わない (#470)
    expect(channel.isConnected()).toBe(false);
    expect(channel.covers(PDS)).toBe(false);
    expect(channel.covers(PDS2)).toBe(true);
    expect(hints).toEqual([{ key: null, pds: PDS }]);
  });

  test('合図になるフレームは数えない (活発な小さな PDS を落とさない)', () => {
    const { sockets } = heavySetup();
    for (let i = 0; i < LIMIT * 10; i++)
      sockets[0]?.handlers.onMessage(commitFrame([`${HINTED}/doc1:${i}`]));
    expect(sockets[0]?.closed).toBe(false);
  });

  test('窓が変われば数え直す (ゆっくり捨てる PDS は落とさない)', () => {
    const { sockets, advance } = heavySetup();
    for (let round = 0; round < 3; round++) {
      for (let i = 0; i < LIMIT; i++) sockets[0]?.handlers.onMessage(noise());
      advance(60_000);
    }
    expect(sockets[0]?.closed).toBe(false);
  });

  test('太いと覚えた PDS には繋ぎ直さず、流れを作り直しても繋がない', async () => {
    const { sockets, heavyPds } = heavySetup();
    for (let i = 0; i <= LIMIT; i++) sockets[0]?.handlers.onMessage(noise());
    sockets[0]?.handlers.onClose();
    await wait(10);
    expect(sockets).toHaveLength(2);

    const again = setup(true, { pdsUrls: [PDS, PDS2], heavyPds });
    expect(again.sockets.map((s) => s.url)).toEqual([firehoseOf(PDS2)]);
  });

  test('期限が過ぎたら繋いで測り直す', () => {
    const { heavyPds, sockets, advance } = heavySetup();
    for (let i = 0; i <= LIMIT; i++) sockets[0]?.handlers.onMessage(noise());
    advance(1000);
    const again = setup(true, { pdsUrls: [PDS], heavyPds });
    expect(again.sockets.map((s) => s.url)).toEqual([firehoseOf(PDS)]);
  });
});

describe('合図の来る PDS (#470)', () => {
  test('繋ぐべき PDS のすべてに繋がって、初めて繋がっているとする', () => {
    const { channel, sockets } = setup(true, { pdsUrls: [PDS, PDS2] });
    sockets[0]?.handlers.onOpen();
    expect(channel.isConnected()).toBe(false);
    expect(channel.covers(PDS)).toBe(true);
    expect(channel.covers(PDS2)).toBe(false);
    sockets[1]?.handlers.onOpen();
    expect(channel.isConnected()).toBe(true);
  });

  test('繋ぐ先が無ければ、繋がっているとしない', () => {
    const { channel } = setup(true, { pdsUrls: [] });
    expect(channel.isConnected()).toBe(false);
  });

  test('URL の書き方の違い (末尾の /) は同じ PDS', () => {
    const { channel, sockets } = setup();
    sockets[0]?.handlers.onOpen();
    expect(channel.covers(`${PDS}/`)).toBe(true);
  });
});
