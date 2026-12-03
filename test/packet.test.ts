/* eslint-disable @stylistic/list-style */
import {assert, describe, test} from 'vitest';
import {DataViewReader} from '../src/reader.ts';
import {Packet} from '../src/packet.ts';

interface Foo {
  type: 'foo';
  foo: number;
  bar: boolean;
  bop: number;
  blort: number;
  conv?: number | string;
  bytes: Uint8Array;
  ascii: string;
  utf8?: string;
  baz: Uint8Array;
  u64?: bigint;
  times?: number[];
  flagSet?: Set<string>;
  bigFlagSet?: Set<string>;
}

interface Temp {
  len: number;
  bits: number;
  flags: number;
  bigFlags: bigint;
}

const CONV = new Map([[1, 'one']]);

describe('Packet', () => {
  test('create', () => {
    const r = new DataViewReader(new Uint8Array([
      0x01, 0x02, 0x03, 0x04,
      0x3, 0x61, 0x62, 0x63,
      0x64,
    ]));
    const p = new Packet<Foo, Temp>(r);
    p.u8('foo')
      .constant('type', 'foo')
      .bits({from: 'foo', to: 'bar', start: 0})
      .u16('bop')
      .bits({from: 'bop', to: 'blort', start: 8, finish: 9})
      .bytes('bytes', 1)
      .u8('len', {temp: true, convert: i => i})
      .bits({fromTemp: 'len', toTemp: 'bits', start: 0, finish: 1})
      .ascii('ascii', p.temp.len)
      .maybe(false, () => p.utf8('utf8', 1))
      .maybe(true, () => p.utf8('utf8', 1))
      .unused('baz')
      .complete();
    assert.deepEqual(p.packet, {
      type: 'foo',
      foo: 1,
      bar: true,
      bop: 0x0203,
      blort: 0x2,
      bytes: new Uint8Array([0x04]),
      ascii: 'abc',
      utf8: 'd',
      baz: new Uint8Array(0),
    });
    p.reset().u8('conv', {convert: b => (CONV.get(b) ?? b)});
    assert.equal(p.packet.conv, 'one');
    p.reset().u32('foo');
    assert.equal(p.packet.foo, 0x01020304);
    p.reset()
      .u64('u64')
      .bits({from: 'u64', to: 'foo', start: 63n, finish: 56n});
    assert.equal(p.packet.u64, 0x0102030403616263n);
    assert.equal(p.packet.foo, 1);
    p.reset()
      .i8('foo', {convert: i => i << 2})
      .i16('bop')
      .i8('blort');
    assert.deepEqual(p.packet as object, {
      foo: 4,
      bop: 0x0203,
      blort: 4,
    });
    assert.equal(p.reset().i32('foo').packet.foo, 0x01020304);
    assert.equal(p.reset().i64('u64').packet.u64, 0x0102030403616263n);
    assert.equal(p.reset().f16('foo').packet.foo, 0.00001537799835205078);
    assert.equal(p.reset().f32('foo').packet.foo, 2.387939260590663e-38);
    assert.equal(p.reset().f64('foo').packet.foo, 8.20788035450169e-304);
    assert.deepEqual(p.reset().times('times', 4, () => r.u8()).packet.times, [
      0x01, 0x02, 0x03, 0x04,
    ]);
    p.reset()
      .u64('bigFlags', {temp: true})
      .u8('flags', {temp: true})
      .bits({fromTemp: 'bigFlags', to: 'bigFlagSet', set: {FOO: 2n, BAR: 1n, BAZ: 0n}})
      .bits({fromTemp: 'flags', to: 'flagSet', set: {FOO: 2, BAR: 1}});

    assert.deepEqual(p.packet as object, {
      bigFlagSet: new Set(['BAR', 'BAZ']),
      flagSet: new Set(['FOO']),
    });

    p.reset()
      .skip(1)
      .u8('foo');
    assert.equal(p.packet.foo, 2);
    assert.throws(() => p.bytes('baz', 8));
  });

  test('bits', () => {
    const r = new DataViewReader(new Uint8Array([0x61, 0x62]));
    const p = new Packet<Foo>(r);
    assert.throws(() => p.bits(
      // @ts-expect-error Intentially invalid
      {}
    ), /Invalid from\/fromTemp/);
  });

  interface While {
    while?: number[];
    str?: string[];
  }

  test('while', () => {
    const r = new DataViewReader(new Uint8Array([0x61, 0x62]));
    const p = new Packet<While>(r);
    p.while('while', () => p.left > 0, (_i, rd) => rd.u8());
    assert.deepEqual(p.packet, {while: [0x61, 0x62]});
    assert.equal(p.offset, 2);
    p.reset().while('str', () => p.left > 0, (i, rd) => `str_${i}: ${rd.u8()}`);
    assert.deepEqual(p.packet, {str: [
      'str_0: 97',
      'str_1: 98',
    ]});
  });

  test('truncation', () => {
    const r = new DataViewReader(new Uint8Array([
      0x01, 0x02, 0x03, 0x04,
      0x3, 0x61, 0x62, 0x63,
      0x64,
    ]), {
      allowTruncation: true,
    });
    const p = new Packet<Foo, Temp>(r);
    assert.equal(p.truncated, false);
    assert.throws(() => {
      p.truncated = false;
    }, /What has be truncated may no longer be read/);

    p.bytes('baz', 64)
      .u8('foo')
      .bits({from: 'foo', to: 'flagSet', set: {FOO: 1}})
      .enableTruncation() // No-op in this case
      .unused('bytes');
    assert.deepEqual(p.packet as object, {});

    assert.equal(p.allowTruncation, true);
    assert.throws(() => {
      p.allowTruncation = false;
    });
  });

  test('littleEndian', () => {
    const r = new DataViewReader(new Uint8Array([0x61, 0x62]));
    const p = new Packet<Foo>(r);
    assert.equal(p.littleEndian, false);
    p.littleEndian = true;
    assert.equal(p.littleEndian, true);
  });
});
