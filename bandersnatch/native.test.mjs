import assert from "node:assert/strict";
import { test } from "node:test";
import { getNativePackageName, loadNativeBinding } from "./src/native.ts";

test("maps supported platforms to native package names", () => {
  assert.equal(getNativePackageName("darwin", "arm64"), "@typeberry/bandersnatch-native-darwin-arm64");
  assert.equal(getNativePackageName("linux", "arm64"), "@typeberry/bandersnatch-native-linux-arm64-gnu");
  assert.equal(getNativePackageName("linux", "x64"), "@typeberry/bandersnatch-native-linux-x64-gnu");
  assert.equal(getNativePackageName("win32", "x64"), undefined);
});

test("loads the native binding for the current host and verifies a seal", async () => {
  const native = await loadNativeBinding();
  const encoder = new TextEncoder();
  const seed = encoder.encode("example seed");
  const input = encoder.encode("example input");
  const aux = encoder.encode("example aux data");

  const pubKeyResult = native.derivePublicKey(seed);
  assert.equal(pubKeyResult[0], 0);
  assert.equal(pubKeyResult.length, 1 + 32);

  const sealResult = native.generateSeal(seed, input, aux);
  assert.equal(sealResult[0], 0);
  assert.equal(sealResult.length, 1 + 96);

  const verifyResult = native.verifySeal(pubKeyResult.subarray(1), sealResult.subarray(1), input, aux);
  assert.equal(verifyResult[0], 0);
  assert.equal(verifyResult.length, 1 + 32);

  const outputHash = native.vrfOutputHash(seed, input);
  assert.deepEqual(new Uint8Array(verifyResult), new Uint8Array(outputHash));
});
