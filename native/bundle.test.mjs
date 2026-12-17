import assert from "node:assert/strict";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { bandersnatch, ed25519, initAll, reedSolomon } from "../dist/index.js";
import bundle from "../dist/package.json" with { type: "json" };
import workspace from "../package.json" with { type: "json" };
import bandersnatchPkg from "../bandersnatch/package.json" with { type: "json" };
import darwin from "../bandersnatch/npm/darwin-arm64/package.json" with { type: "json" };
import linuxArm64 from "../bandersnatch/npm/linux-arm64-gnu/package.json" with { type: "json" };
import linuxX64 from "../bandersnatch/npm/linux-x64-gnu/package.json" with { type: "json" };

await initAll();

test("optional native packages use the exact release version", () => {
  for (const platform of [darwin, linuxArm64, linuxX64]) {
    assert.equal(platform.version, bundle.version);
    assert.equal(bundle.optionalDependencies[platform.name], platform.version);
    assert.equal(bandersnatchPkg.optionalDependencies[platform.name], platform.version);
    assert.equal(workspace.optionalDependencies[platform.name], platform.version);
  }
});

test("Bandersnatch init() loads local WASM in Node without the native package", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "bandersnatch-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  for (const path of [
    "bandersnatch/package.json",
    "bandersnatch/dist",
    "bandersnatch/wasm-binding/pkg",
    "dist",
  ]) {
    await cp(new URL(`../${path}`, import.meta.url), join(dir, path), { recursive: true });
  }
  const standalone = await import(pathToFileURL(join(dir, "bandersnatch/dist/index.js")));
  const bundled = await import(pathToFileURL(join(dir, "dist/index.js")));
  const seed = new Uint8Array(32);
  const expected = new Uint8Array(bandersnatch.derivePublicKey(seed));
  for (const init of [standalone.default, bundled.bandersnatch.default]) {
    const api = await init();
    assert.equal(api.isNativeBinding(), false);
    assert.deepEqual(api.derivePublicKey(seed), expected);
  }
});

test("native and standalone WASM bundles produce the same JAM seal", async (t) => {
  assert.equal(bandersnatch.isNativeBinding(), true, bandersnatch.getNativeBindingError());

  // Load a second copy outside the workspace without the optional native package.
  const dir = await mkdtemp(join(tmpdir(), "typeberry-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await cp(new URL("../dist/", import.meta.url), dir, { recursive: true });
  const wasm = await import(pathToFileURL(join(dir, "index.js")));
  await wasm.initAll();
  assert.equal(wasm.bandersnatch.isNativeBinding(), false);

  const encoder = new TextEncoder();
  const seed = encoder.encode("example seed");
  const input = encoder.encode("example input");
  const aux = encoder.encode("example aux data");
  const seal = bandersnatch.generateSeal(seed, input, aux);
  assert.equal(seal[0], 0);
  assert.equal(seal.length, 1 + 96);
  assert.deepEqual(wasm.bandersnatch.generateSeal(seed, input, aux), new Uint8Array(seal));
});

test("Ed25519 verifies the empty message from RFC 8032", () => {
  const record = Buffer.from(
    "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a" +
    "e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e06522490155" +
    "5fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b" +
    "00", "hex"
  );
  assert.equal(ed25519.verify_ed25519_batch(record), true);
  record[32] ^= 1;
  assert.equal(ed25519.verify_ed25519_batch(record), false);
});

test("Reed-Solomon recovers original shards from parity alone", () => {
  const { ShardsCollection, encode, decode } = reedSolomon;
  const data = Uint8Array.from({ length: 3 * 64 }, (_, i) => i);
  const parity = encode(5, new ShardsCollection(64, data));
  const indices = parity.take_indices();
  const restored = decode(3, 5, new ShardsCollection(64, parity.take_data(), indices));
  assert.deepEqual(restored.take_data(), data);
});
