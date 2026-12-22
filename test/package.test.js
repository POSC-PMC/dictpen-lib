import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validatePackage } from '../dist/cli/package.js';

const testsRoot = fileURLToPath(new URL('../build/tests/', import.meta.url));

function elfHeader(arch) {
  const arm = arch === 'arm';
  const data = Buffer.alloc(arm ? 52 : 64);
  data.set([0x7f, 0x45, 0x4c, 0x46, arm ? 1 : 2, 1, 1]);
  data.writeUInt16LE(3, 16); // ET_DYN
  data.writeUInt16LE(arm ? 40 : 183, 18); // EM_ARM / EM_AARCH64
  data.writeUInt32LE(1, 20); // EV_CURRENT
  if (arm) {
    data.writeUInt32LE(0x05000400, 36); // EABI5, hard-float ABI
    data.writeUInt16LE(52, 40);
    data.writeUInt16LE(32, 42);
    data.writeUInt16LE(40, 46);
  } else {
    data.writeUInt16LE(64, 52);
    data.writeUInt16LE(56, 54);
    data.writeUInt16LE(64, 58);
  }
  return data;
}

async function fixture(t, source, { name = 'libcrypto.so.1.1', built = source } = {}) {
  await mkdir(testsRoot, { recursive: true });
  const root = await mkdtemp(join(testsRoot, 'package-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'libs'), { recursive: true });
  await mkdir(join(root, '.falcon_/libs'), { recursive: true });
  const pkg = { appid: '8000000000000996', version: '1.0.0' };
  await writeFile(join(root, 'package.json'), JSON.stringify(pkg));
  await writeFile(join(root, 'libs', name), source);
  const files = { 'app.js.bin': Buffer.from('fixture bytecode'), ['libs/' + name]: built };
  const cert = {};
  for (const [file, data] of Object.entries(files)) {
    await writeFile(join(root, '.falcon_', file), data);
    cert[file] = { size: data.length, md5: createHash('md5').update(data).digest('hex') };
  }
  const manifest = { ...pkg, cert };
  const manifestPath = join(root, '.falcon_/manifest.json');
  await writeFile(manifestPath, JSON.stringify(manifest));
  return { root, manifest, manifestPath };
}

for (const [arch, other] of [['arm', 'aarch64'], ['aarch64', 'arm']]) {
  test(`rejects partial ${arch} headers and non-shared ELF in .so files`, async t => {
    const data = elfHeader(arch);
    const short = await fixture(t, data.subarray(0, arch === 'arm' ? 40 : 20));
    await assert.rejects(validatePackage(short.root, arch), /Invalid ELF header/);
    data.writeUInt16LE(1, 16);
    const object = await fixture(t, data);
    await assert.rejects(validatePackage(object.root, arch), /Invalid ELF header/);
  });
  test(`rejects ${other} versioned shared libraries in an ${arch} package`, async t => {
    const { root } = await fixture(t, elfHeader(other));
    await assert.rejects(validatePackage(root, arch), {
      message: `Wrong ELF architecture for ${arch}: libcrypto.so.1.1`,
    });
  });

  for (const name of ['libnative.so', 'libcrypto.so.1.1', 'native-module']) {
    test(`accepts a matching ${arch === 'arm' ? 'ARMHF' : 'AArch64'} ELF named ${name}`, async t => {
      const { root } = await fixture(t, elfHeader(arch), { name });
      await validatePackage(root, arch);
    });
  }

  for (const [field, mutate] of [
    ['class', data => { data[4] = arch === 'arm' ? 2 : 1; }],
    ['endianness', data => { data[5] = 2; data.writeUInt16BE(arch === 'arm' ? 40 : 183, 18); }],
    ['machine', data => { data.writeUInt16LE(62, 18); }],
  ]) {
    test(`rejects an incorrect ELF ${field} in an ${arch} versioned library`, async t => {
      const data = elfHeader(arch);
      mutate(data);
      const { root } = await fixture(t, data);
      await assert.rejects(validatePackage(root, arch), {
        message: `Wrong ELF architecture for ${arch}: libcrypto.so.1.1`,
      });
    });
  }
}

for (const name of ['assets/data', 'icon.png']) {
  test(`rejects ELF outside libs even with a valid cert or icon exemption: ${name}`, async t => {
    const { root, manifest, manifestPath } = await fixture(t, elfHeader('arm'));
    const bytes = elfHeader('arm');
    await mkdir(join(root, '.falcon_', 'assets'));
    await writeFile(join(root, '.falcon_', name), bytes);
    if (name === 'icon.png') {
      manifest.icon = name;
      await writeFile(join(root, 'package.json'), JSON.stringify({ ...manifest, icon: name }));
    } else {
      manifest.cert[name] = { size: bytes.length, md5: createHash('md5').update(bytes).digest('hex') };
    }
    await writeFile(manifestPath, JSON.stringify(manifest));
    await assert.rejects(validatePackage(root, 'arm'), /ELF outside libs/);
  });
}

test('validates ELF architecture even without a shared-library suffix', async t => {
  const { root } = await fixture(t, elfHeader('aarch64'), { name: 'native-module' });
  await assert.rejects(validatePackage(root, 'arm'), {
    message: 'Wrong ELF architecture for arm: native-module',
  });
});

for (const [label, data] of [
  ['non-ELF content', Buffer.alloc(64)],
  ['a truncated ELF header', elfHeader('arm').subarray(0, 19)],
]) {
  test(`rejects ${label} in a versioned shared library`, async t => {
    const { root } = await fixture(t, data);
    await assert.rejects(validatePackage(root, 'arm'), {
      message: 'Wrong ELF architecture for arm: libcrypto.so.1.1',
    });
  });
}

for (const [label, flags] of [
  ['soft-float', 0x05000200],
  ['unspecified float ABI', 0x05000000],
  ['conflicting soft/hard-float flags', 0x05000600],
  ['missing EABI version', 0x00000400],
  ['EABI4', 0x04000400],
  ['EABI7', 0x07000400],
]) {
  test(`rejects ARM32 ${label} libraries for an ARMHF target`, async t => {
    const data = elfHeader('arm');
    data.writeUInt32LE(flags, 36);
    const { root } = await fixture(t, data);
    await assert.rejects(validatePackage(root, 'arm'), {
      message: 'Wrong ELF ABI for arm (expected EABI5 hard-float): libcrypto.so.1.1',
    });
  });
}

for (const name of ['libnative.so', 'native-module']) {
  test(`validates the ARMHF ABI of ${name}`, async t => {
    const data = elfHeader('arm');
    data.writeUInt32LE(0x05000200, 36);
    const { root } = await fixture(t, data, { name });
    await assert.rejects(validatePackage(root, 'arm'), {
      message: `Wrong ELF ABI for arm (expected EABI5 hard-float): ${name}`,
    });
  });
}

for (const length of [36, 39]) {
  test(`rejects an ARM32 ELF truncated at ${length} bytes before reading ABI flags`, async t => {
    const { root } = await fixture(t, elfHeader('arm').subarray(0, length));
    await assert.rejects(validatePackage(root, 'arm'), {
      message: 'Wrong ELF ABI for arm (expected EABI5 hard-float): libcrypto.so.1.1',
    });
  });
}

test('accepts ARMHF with additional non-ABI ELF flags', async t => {
  const data = elfHeader('arm');
  data.writeUInt32LE(0x05000420, 36); // EABI5 hard-float, plus EF_ARM_PIC.
  const { root } = await fixture(t, data);
  await validatePackage(root, 'arm');
});

test('retains cert validation for versioned libraries', async t => {
  const { root, manifest, manifestPath } = await fixture(t, elfHeader('arm'));
  manifest.cert['libs/libcrypto.so.1.1'].md5 = '0'.repeat(32);
  await writeFile(manifestPath, JSON.stringify(manifest));
  await assert.rejects(validatePackage(root, 'arm'), {
    message: 'Manifest cert mismatch: libs/libcrypto.so.1.1',
  });
});

test('retains source/compiled library byte consistency checks', async t => {
  const source = elfHeader('arm');
  const built = Buffer.from(source);
  built.writeUInt32LE(0x05000200, 36); // Different ABI flags, but the same ELF class/machine.
  const { root } = await fixture(t, source, { built });
  await assert.rejects(validatePackage(root, 'arm'), {
    message: 'Library changed: libcrypto.so.1.1',
  });
});

test('retains source/compiled library list consistency checks', async t => {
  const { root } = await fixture(t, elfHeader('arm'));
  await rm(join(root, 'libs/libcrypto.so.1.1'));
  await assert.rejects(validatePackage(root, 'arm'), {
    message: 'Source and compiled library lists differ.',
  });
});
