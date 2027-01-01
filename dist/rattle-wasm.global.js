var rattleWasm = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // src/global.mjs
  var global_exports = {};
  __export(global_exports, {
    Compiler: () => Compiler,
    createCompiler: () => createCompiler
  });

  // host/files.mjs
  var ENOENT = 2n;
  var EBADF = 9n;
  var EEXIST = 17n;
  var ENOTDIR = 20n;
  var EISDIR = 21n;
  var EINVAL = 22n;
  var EFBIG = 27n;
  var ERANGE = 34n;
  var ESPIPE = 29n;
  var MOST_BYTES = 2147418112;
  var O_ACCMODE = 3;
  var O_CREAT = 64;
  var O_EXCL = 128;
  var O_TRUNC = 512;
  var O_APPEND = 1024;
  var O_DIRECTORY = 65536;
  var AT_FDCWD = -100;
  var S_IFDIR = 16384;
  var S_IFREG = 32768;
  var S_IFCHR = 8192;
  function clean(path) {
    const parts = [];
    for (const part of path.split("/")) {
      if (part === "" || part === ".") continue;
      if (part === "..") parts.pop();
      else parts.push(part);
    }
    return parts.join("/");
  }
  var Files = class {
    constructor(initial = {}, onChange = () => {
    }) {
      this.files = /* @__PURE__ */ new Map();
      this.folders = /* @__PURE__ */ new Set(["", "dev"]);
      this.devices = /* @__PURE__ */ new Map([["dev/null", 259]]);
      this.cwd = "";
      this.open = /* @__PURE__ */ new Map();
      this.isTaken = (fd) => fd < 3;
      this.onChange = onChange;
      this.inodes = /* @__PURE__ */ new Map();
      this.modes = /* @__PURE__ */ new Map();
      for (const [path, bytes] of Object.entries(initial)) {
        const name = clean(path);
        this.files.set(name, Uint8Array.from(bytes));
        this.addParents(name);
      }
    }
    addParents(name) {
      const parts = name.split("/");
      for (let count = 1; count < parts.length; count += 1) this.folders.add(parts.slice(0, count).join("/"));
    }
    addFolder(path) {
      const name = clean(path);
      this.addParents(name);
      this.folders.add(name);
    }
    inode(name) {
      if (!this.inodes.has(name)) this.inodes.set(name, this.inodes.size + 2);
      return this.inodes.get(name);
    }
    resolve(folder, path) {
      if (path.startsWith("/")) return clean(path);
      if (folder === AT_FDCWD) return clean(`${this.cwd}/${path}`);
      const entry = this.open.get(folder);
      if (!entry || !entry.folder) return null;
      return clean(`${entry.name}/${path}`);
    }
    parentExists(name) {
      const cut = name.lastIndexOf("/");
      return this.folders.has(cut < 0 ? "" : name.slice(0, cut));
    }
    openAt(folder, path, flags, mode = 438) {
      if (path === "") return -ENOENT;
      const name = this.resolve(folder, path);
      if (name === null) return -EBADF;
      if (this.folders.has(name)) {
        if ((flags & O_ACCMODE) !== 0) return -EISDIR;
        const fd2 = this.lowest();
        this.open.set(fd2, { name, folder: true, position: 0, flags });
        return BigInt(fd2);
      }
      if (this.devices.has(name)) {
        if (flags & O_DIRECTORY) return -ENOTDIR;
        const fd2 = this.lowest();
        this.open.set(fd2, { name, folder: false, device: true, position: 0, flags });
        return BigInt(fd2);
      }
      if (flags & O_DIRECTORY) return this.files.has(name) ? -ENOTDIR : -ENOENT;
      if (!this.files.has(name)) {
        if (!(flags & O_CREAT)) return -ENOENT;
        if (!this.parentExists(name)) return -ENOENT;
        this.files.set(name, new Uint8Array(0));
        this.modes.set(name, mode & 511 & ~18);
        this.onChange(name, this.files.get(name));
      } else if (flags & O_CREAT && flags & O_EXCL) {
        return -EEXIST;
      }
      if (flags & O_TRUNC && (flags & O_ACCMODE) !== 0) {
        this.files.set(name, new Uint8Array(0));
        this.onChange(name, this.files.get(name));
      }
      const fd = this.lowest();
      this.open.set(fd, { name, folder: false, position: 0, flags, changed: false });
      return BigInt(fd);
    }
    lowest() {
      let fd = 0;
      while (this.open.has(fd) || this.isTaken(fd)) fd += 1;
      return fd;
    }
    share(from, to) {
      this.open.set(to, this.open.get(from));
    }
    close(fd) {
      const entry = this.open.get(fd);
      if (!entry) return -EBADF;
      this.open.delete(fd);
      if (entry.changed && this.files.has(entry.name)) this.onChange(entry.name, this.files.get(entry.name));
      return 0n;
    }
    has(fd) {
      return this.open.has(fd);
    }
    read(fd, target, offset = null) {
      const entry = this.open.get(fd);
      if (!entry) return -EBADF;
      if (entry.folder) return -EISDIR;
      if ((entry.flags & O_ACCMODE) === 1) return -EBADF;
      if (entry.device) return 0n;
      const data = this.files.get(entry.name) ?? new Uint8Array(0);
      const from = offset === null ? entry.position : offset;
      if (from < 0) return -EINVAL;
      const count = Math.max(0, Math.min(target.length, data.length - from));
      target.set(data.subarray(from, from + count));
      if (offset === null) entry.position += count;
      return BigInt(count);
    }
    write(fd, source, offset = null) {
      const entry = this.open.get(fd);
      if (!entry) return -EBADF;
      if (entry.folder) return -EISDIR;
      if ((entry.flags & O_ACCMODE) === 0) return -EBADF;
      if (entry.device) return BigInt(source.length);
      let data = this.files.get(entry.name) ?? new Uint8Array(0);
      let from = offset === null ? entry.position : offset;
      if (offset === null && entry.flags & O_APPEND) from = data.length;
      if (from < 0) return -EINVAL;
      const end = from + source.length;
      if (end > MOST_BYTES) return -EFBIG;
      if (end > data.length) {
        const grown = new Uint8Array(Math.max(end, Math.min(data.length * 2, end + (1 << 20))));
        grown.set(data);
        data = grown.subarray(0, end);
      }
      data.set(source, from);
      this.files.set(entry.name, data);
      entry.changed = true;
      if (offset === null) entry.position = end;
      return BigInt(source.length);
    }
    seek(fd, offset, whence) {
      const entry = this.open.get(fd);
      if (!entry) return -EBADF;
      if (entry.folder) {
        if (offset !== 0 || whence !== 0) return -ESPIPE;
        entry.position = 0;
        entry.listing = null;
        return 0n;
      }
      if (entry.device) return 0n;
      const size = (this.files.get(entry.name) ?? []).length;
      const base = whence === 0 ? 0 : whence === 1 ? entry.position : whence === 2 ? size : -1;
      if (base < 0 || base + offset < 0) return -EINVAL;
      entry.position = base + offset;
      return BigInt(entry.position);
    }
    truncate(fd, size) {
      const entry = this.open.get(fd);
      if (!entry || entry.folder) return -EBADF;
      if (entry.device) return -EINVAL;
      if (size < 0) return -EINVAL;
      if (size > MOST_BYTES) return -EFBIG;
      const data = this.files.get(entry.name) ?? new Uint8Array(0);
      const next = new Uint8Array(size);
      next.set(data.subarray(0, Math.min(size, data.length)));
      this.files.set(entry.name, next);
      entry.changed = true;
      return 0n;
    }
    describe(name) {
      if (this.devices.has(name)) {
        return { mode: S_IFCHR | 438, size: 0, inode: this.inode(name), device: this.devices.get(name) };
      }
      if (this.folders.has(name)) return { mode: S_IFDIR | 493, size: 0, inode: this.inode(`${name}/`) };
      if (this.files.has(name)) {
        return { mode: S_IFREG | (this.modes.get(name) ?? 420), size: this.files.get(name).length, inode: this.inode(name) };
      }
      return null;
    }
    entries(fd, target) {
      const entry = this.open.get(fd);
      if (!entry) return -EBADF;
      if (!entry.folder) return -ENOTDIR;
      if (!entry.listing) {
        const prefix = entry.name === "" ? "" : `${entry.name}/`;
        const inside = (name) => name !== "" && name.startsWith(prefix) && !name.slice(prefix.length).includes("/");
        const folders = [...this.folders].filter(inside).map((name) => [name.slice(prefix.length), 4, `${name}/`]);
        const files = [...this.files.keys()].filter(inside).map((name) => [name.slice(prefix.length), 8, name]);
        const own = `${entry.name}/`;
        entry.listing = [[".", 4, own], ["..", 4, own], ...[...folders, ...files].sort((a, b) => a[0] < b[0] ? -1 : 1)];
      }
      const data = new DataView(target.buffer, target.byteOffset, target.length);
      const encoder2 = new TextEncoder();
      let used = 0;
      while (entry.position < entry.listing.length) {
        const [name, kind, key] = entry.listing[entry.position];
        const text = encoder2.encode(name);
        const size = 19 + text.length + 1 + 7 & ~7;
        if (used + size > target.length) {
          if (used === 0) return -EINVAL;
          break;
        }
        target.fill(0, used, used + size);
        data.setBigUint64(used, BigInt(this.inode(key)), true);
        data.setBigInt64(used + 8, BigInt(entry.position + 1), true);
        data.setUint16(used + 16, size, true);
        data.setUint8(used + 18, kind);
        target.set(text, used + 19);
        used += size;
        entry.position += 1;
      }
      return BigInt(used);
    }
    describeOpen(fd) {
      const entry = this.open.get(fd);
      return entry ? this.describe(entry.name) : null;
    }
    describeAt(folder, path) {
      if (path === "") return folder === AT_FDCWD ? null : this.describeOpen(folder);
      const name = this.resolve(folder, path);
      return name === null ? null : this.describe(name);
    }
    enter(folder, path) {
      if (path === "") return -ENOENT;
      const name = this.resolve(folder, path);
      if (name === null) return -EBADF;
      if (!this.folders.has(name)) return this.files.has(name) || this.devices.has(name) ? -ENOTDIR : -ENOENT;
      this.cwd = name;
      return 0n;
    }
    enterOpen(fd) {
      const entry = this.open.get(fd);
      if (!entry) return -EBADF;
      if (!entry.folder) return -ENOTDIR;
      this.cwd = entry.name;
      return 0n;
    }
    makeFolder(folder, path) {
      if (path === "") return -ENOENT;
      const name = this.resolve(folder, path);
      if (name === null) return -EBADF;
      if (this.folders.has(name) || this.files.has(name) || this.devices.has(name)) return -EEXIST;
      if (!this.parentExists(name)) return -ENOENT;
      this.folders.add(name);
      return 0n;
    }
    remove(folder, path, wantsFolder) {
      if (path === "") return -ENOENT;
      const name = this.resolve(folder, path);
      if (name === null) return -EBADF;
      if (wantsFolder) {
        if (!this.folders.has(name)) return this.files.has(name) ? -ENOTDIR : -ENOENT;
        this.folders.delete(name);
        return 0n;
      }
      if (this.folders.has(name)) return -EISDIR;
      if (!this.files.delete(name)) return -ENOENT;
      this.modes.delete(name);
      this.onChange(name, null);
      return 0n;
    }
    rename(fromFolder, from, toFolder, to) {
      if (from === "" || to === "") return -ENOENT;
      const source = this.resolve(fromFolder, from);
      const target = this.resolve(toFolder, to);
      if (source === null || target === null) return -EBADF;
      if (!this.files.has(source)) return -ENOENT;
      if (!this.parentExists(target)) return -ENOENT;
      this.files.set(target, this.files.get(source));
      this.files.delete(source);
      if (this.modes.has(source)) this.modes.set(target, this.modes.get(source));
      this.modes.delete(source);
      for (const entry of this.open.values()) if (entry.name === source) entry.name = target;
      this.onChange(source, null);
      this.onChange(target, this.files.get(target));
      return 0n;
    }
  };
  function fileCalls(files, access) {
    const { bytes, view, at } = access;
    const decoder2 = new TextDecoder();
    const text = (pointer, size) => {
      const raw = bytes(pointer, size);
      const end = raw.indexOf(0);
      return decoder2.decode(raw.slice(0, end < 0 ? raw.length : end));
    };
    const signed = (value) => Number(BigInt.asIntN(32, value));
    const seconds = () => BigInt(Math.floor(Date.now() / 1e3));
    function writeStat(pointer, found) {
      const data = view();
      const base = at(pointer);
      bytes(pointer, 144n).fill(0);
      data.setBigUint64(base, 1n, true);
      data.setBigUint64(base + 8, BigInt(found.inode), true);
      data.setBigUint64(base + 16, 1n, true);
      data.setUint32(base + 24, found.mode, true);
      data.setBigUint64(base + 40, BigInt(found.device ?? 0), true);
      data.setBigInt64(base + 48, BigInt(found.size), true);
      data.setBigInt64(base + 56, 4096n, true);
      data.setBigInt64(base + 64, BigInt(Math.ceil(found.size / 512)), true);
      for (const offset of [72, 88, 104]) data.setBigInt64(base + offset, seconds(), true);
      return 0n;
    }
    function writeStatx(pointer, found) {
      const data = view();
      const base = at(pointer);
      bytes(pointer, 256n).fill(0);
      data.setUint32(base, 2047, true);
      data.setUint32(base + 4, 4096, true);
      data.setUint32(base + 16, 1, true);
      data.setUint16(base + 28, found.mode, true);
      data.setBigUint64(base + 32, BigInt(found.inode), true);
      data.setBigUint64(base + 40, BigInt(found.size), true);
      data.setBigUint64(base + 48, BigInt(Math.ceil(found.size / 512)), true);
      for (const offset of [64, 80, 96, 112]) data.setBigInt64(base + offset, seconds(), true);
      data.setUint32(base + 128, (found.device ?? 0) >> 8, true);
      data.setUint32(base + 132, (found.device ?? 0) & 255, true);
      return 0n;
    }
    return {
      openat: (folder, path, flags, mode, size) => files.openAt(signed(folder), text(path, size), Number(flags), Number(mode)),
      getdents64: (fd, pointer, size) => files.entries(Number(fd), bytes(pointer, size)),
      chdir: (path, size) => files.enter(AT_FDCWD, text(path, size)),
      fchdir: (fd) => files.enterOpen(Number(fd)),
      getcwd(pointer, size) {
        const name = new TextEncoder().encode(`/${files.cwd}\0`);
        if (BigInt(name.length) > size) return -ERANGE;
        bytes(pointer, BigInt(name.length)).set(name);
        return BigInt(name.length);
      },
      close: (fd) => files.close(Number(fd)),
      lseek: (fd, offset, whence) => files.seek(Number(fd), Number(BigInt.asIntN(64, offset)), Number(whence)),
      pread64: (fd, pointer, size, offset) => files.read(Number(fd), bytes(pointer, size), Number(offset)),
      pwrite64: (fd, pointer, size, offset) => files.write(Number(fd), bytes(pointer, size).slice(), Number(offset)),
      ftruncate: (fd, size) => files.truncate(Number(fd), Number(size)),
      fsync: (fd) => files.has(Number(fd)) ? 0n : -EBADF,
      fdatasync: (fd) => files.has(Number(fd)) ? 0n : -EBADF,
      fstat(fd, pointer) {
        const found = files.describeOpen(Number(fd)) ?? access.describe(Number(fd));
        return found ? writeStat(pointer, found) : -EBADF;
      },
      readlink(path, pointer, most, size) {
        return files.describeAt(AT_FDCWD, text(path, size)) ? -EINVAL : -ENOENT;
      },
      readlinkat(folder, path, pointer, most, size) {
        return files.describeAt(signed(folder), text(path, size)) ? -EINVAL : -ENOENT;
      },
      newfstatat(folder, path, pointer, flags, size) {
        const found = files.describeAt(signed(folder), text(path, size));
        return found ? writeStat(pointer, found) : -ENOENT;
      },
      statx(folder, path, flags, mask, pointer, size) {
        const found = files.describeAt(signed(folder), text(path, size));
        return found ? writeStatx(pointer, found) : -ENOENT;
      },
      mkdir: (path, mode, size) => files.makeFolder(AT_FDCWD, text(path, size)),
      mkdirat: (folder, path, mode, size) => files.makeFolder(signed(folder), text(path, size)),
      unlink: (path, size) => files.remove(AT_FDCWD, text(path, size), false),
      unlinkat: (folder, path, flags, size) => files.remove(signed(folder), text(path, size), (Number(flags) & 512) !== 0),
      rename: (from, to, fromSize, toSize) => files.rename(AT_FDCWD, text(from, fromSize), AT_FDCWD, text(to, toSize)),
      renameat: (fromFolder, from, toFolder, to, fromSize, toSize) => files.rename(signed(fromFolder), text(from, fromSize), signed(toFolder), text(to, toSize)),
      renameat2: (fromFolder, from, toFolder, to, flags, fromSize, toSize) => files.rename(signed(fromFolder), text(from, fromSize), signed(toFolder), text(to, toSize))
    };
  }

  // host/streams.mjs
  var EBADF2 = 9n;
  var EAGAIN = 11n;
  var EFAULT = 14n;
  var EINVAL2 = 22n;
  var EPIPE = 32n;
  var S_IFIFO = 4096;
  var S_IFCHR2 = 8192;
  var POLLIN = 1;
  var POLLOUT = 4;
  var POLLHUP = 16;
  var POLLNVAL = 32;
  var Streams = class {
    constructor(files) {
      this.files = files;
      this.open = /* @__PURE__ */ new Map([
        [0, { kind: "in" }],
        [1, { kind: "out" }],
        [2, { kind: "err" }]
      ]);
      this.closing = /* @__PURE__ */ new Set();
      files.isTaken = (fd) => this.open.has(fd);
    }
    get(fd) {
      return this.open.get(fd);
    }
    has(fd) {
      return this.open.has(fd) || this.files.has(fd);
    }
    free(least) {
      let fd = least;
      while (this.has(fd)) fd += 1;
      return fd;
    }
    close(fd) {
      this.closing.delete(fd);
      const entry = this.open.get(fd);
      if (!entry) return this.files.close(fd);
      this.open.delete(fd);
      if (entry.pipe) entry.pipe[entry.kind] -= 1;
      return 0n;
    }
    copy(from, to) {
      if (!this.has(from)) return -EBADF2;
      if (from === to) return BigInt(to);
      if (this.has(to)) this.close(to);
      const entry = this.open.get(from);
      if (entry) {
        this.open.set(to, entry);
        if (entry.pipe) entry.pipe[entry.kind] += 1;
      } else {
        this.files.share(from, to);
      }
      return BigInt(to);
    }
    pipe(hurried = false) {
      const pipe = { data: new Uint8Array(0), reader: 1, writer: 1, hurried };
      const reader = this.free(0);
      this.open.set(reader, { kind: "reader", pipe });
      const writer = this.free(0);
      this.open.set(writer, { kind: "writer", pipe });
      return [reader, writer];
    }
    put(fd, chunk) {
      const entry = this.open.get(fd);
      if (!entry || entry.kind !== "writer") return -EBADF2;
      if (entry.pipe.reader === 0) return -EPIPE;
      const joined = new Uint8Array(entry.pipe.data.length + chunk.length);
      joined.set(entry.pipe.data);
      joined.set(chunk, entry.pipe.data.length);
      entry.pipe.data = joined;
      return BigInt(chunk.length);
    }
    take(fd, most, keeps = false) {
      const entry = this.open.get(fd);
      if (!entry || entry.kind !== "reader") return -EBADF2;
      const chunk = entry.pipe.data.slice(0, most);
      if (chunk.length === 0 && most > 0) return entry.pipe.writer === 0 ? chunk : -EAGAIN;
      if (!keeps) entry.pipe.data = entry.pipe.data.slice(chunk.length);
      return chunk;
    }
    waits(fd) {
      const entry = this.open.get(fd);
      if (!entry) return false;
      return entry.kind === "in" || entry.kind === "reader" && !entry.pipe.hurried;
    }
    describe(fd) {
      const entry = this.open.get(fd);
      if (!entry) return null;
      return entry.pipe ? { mode: S_IFIFO | 384, size: 0, inode: 2 } : { mode: S_IFCHR2 | 400, size: 0, inode: 3 };
    }
    ready(fd, events, hasInput) {
      const entry = this.open.get(fd);
      if (!entry) return this.files.has(fd) ? events & (POLLIN | POLLOUT) : POLLNVAL;
      if (entry.kind === "in") return hasInput() ? events & POLLIN : 0;
      if (entry.kind === "reader") {
        if (entry.pipe.data.length > 0) return events & POLLIN;
        return entry.pipe.writer === 0 ? POLLHUP : 0;
      }
      return events & POLLOUT;
    }
  };
  function streamCalls(streams, access, io) {
    const { bytes, view, at } = access;
    const terminal = (fd) => {
      const entry = streams.get(Number(fd));
      return entry !== void 0 && !entry.pipe;
    };
    function write(fd, chunk) {
      const target = Number(fd);
      if (streams.files.has(target)) return streams.files.write(target, chunk);
      const entry = streams.get(target);
      if (!entry) return -EBADF2;
      const size = BigInt(chunk.length);
      if (entry.kind === "out") io.stdout(chunk);
      else if (entry.kind === "err") io.stderr(chunk);
      else return streams.put(target, chunk);
      return size;
    }
    function chosen(n, pointer, wanted, hasInput) {
      if (pointer === 0n) return 0;
      const set = bytes(pointer, 128n);
      let count = 0;
      for (let fd = 0; fd < 1024; fd += 1) {
        const bit = 1 << (fd & 7);
        if (!(set[fd >> 3] & bit)) continue;
        const seen = fd < Number(n) ? streams.ready(fd, wanted, hasInput) : 0;
        if (seen & wanted) count += 1;
        else set[fd >> 3] &= ~bit;
      }
      return count;
    }
    function select(n, readers, writers, others, nanos) {
      const hasInput = () => io.waitInput(0);
      let count = chosen(n, readers, POLLIN, hasInput) + chosen(n, writers, POLLOUT, hasInput);
      if (others !== 0n) bytes(others, 128n).fill(0);
      if (count === 0 && nanos > 0n) io.sleep(nanos);
      return BigInt(count);
    }
    const interval = (pointer) => {
      const data = view();
      return data.getBigInt64(at(pointer), true) * 1000000000n + data.getBigInt64(at(pointer) + 8, true);
    };
    return {
      write,
      terminal,
      calls: {
        close: (fd) => streams.close(Number(fd)),
        dup: (fd) => streams.copy(Number(fd), streams.free(0)),
        dup2: (from, to) => streams.copy(Number(from), Number(to)),
        dup3: (from, to) => from === to ? -EINVAL2 : streams.copy(Number(from), Number(to)),
        fcntl_dupfd: (fd, command, least) => streams.copy(Number(fd), streams.free(Number(least))),
        fcntl_dupfd_cloexec(fd, command, least) {
          const made = streams.copy(Number(fd), streams.free(Number(least)));
          if (made >= 0n) streams.closing.add(Number(made));
          return made;
        },
        fcntl_getfd(fd) {
          if (!streams.has(Number(fd))) return -EBADF2;
          return streams.closing.has(Number(fd)) ? 1n : 0n;
        },
        fcntl_setfd(fd, command, value) {
          if (!streams.has(Number(fd))) return -EBADF2;
          if (value & 1n) streams.closing.add(Number(fd));
          else streams.closing.delete(Number(fd));
          return 0n;
        },
        close_range_cloexec(first, last) {
          for (const fd of [...streams.open.keys(), ...streams.files.open.keys()]) {
            if (fd >= Number(first) && fd <= Number(last)) streams.closing.add(fd);
          }
          return 0n;
        },
        pipe(pointer) {
          const [reader, writer] = streams.pipe();
          view().setInt32(at(pointer), reader, true);
          view().setInt32(at(pointer) + 4, writer, true);
          return 0n;
        },
        pipe2(pointer, flags) {
          const [reader, writer] = streams.pipe((flags & 0o4000n) !== 0n);
          view().setInt32(at(pointer), reader, true);
          view().setInt32(at(pointer) + 4, writer, true);
          if (flags & 0o2000000n) {
            streams.closing.add(reader);
            streams.closing.add(writer);
          }
          return 0n;
        },
        tee(from, to, size) {
          const chunk = streams.take(Number(from), Number(size), true);
          return chunk instanceof Uint8Array ? streams.put(Number(to), chunk) : chunk;
        },
        splice(from, fromOffset, to, toOffset, size) {
          if (fromOffset !== 0n || toOffset !== 0n) return -EINVAL2;
          const chunk = streams.take(Number(from), Number(size), true);
          if (!(chunk instanceof Uint8Array)) return chunk;
          const moved = write(to, chunk);
          if (moved > 0n) streams.take(Number(from), Number(moved));
          return moved;
        },
        select(n, readers, writers, others, timeout) {
          let nanos = 0n;
          if (timeout !== 0n) {
            const data = view();
            nanos = data.getBigInt64(at(timeout), true) * 1000000000n + data.getBigInt64(at(timeout) + 8, true) * 1000n;
          }
          return select(n, readers, writers, others, nanos);
        },
        pselect6(n, readers, writers, others, timeout) {
          return select(n, readers, writers, others, timeout === 0n ? 0n : interval(timeout));
        },
        gettimeofday(pointer) {
          if (pointer === 0n) return 0n;
          const nanos = io.realtime();
          view().setBigInt64(at(pointer), nanos / 1000000000n, true);
          view().setBigInt64(at(pointer) + 8, nanos % 1000000000n / 1000n, true);
          return 0n;
        },
        nanosleep(request) {
          if (request === 0n) return -EFAULT;
          io.sleep(interval(request));
          return 0n;
        },
        clock_nanosleep(clock, flags, request) {
          if (request === 0n) return -EFAULT;
          let nanos = interval(request);
          if (flags & 1n) nanos -= Number(clock) === 0 ? io.realtime() : io.monotonic();
          if (nanos > 0n) io.sleep(nanos);
          return 0n;
        }
      }
    };
  }

  // host/host.mjs
  var EAGAIN2 = 11n;
  var EBADF3 = 9n;
  var EINVAL3 = 22n;
  var ENOSYS = 38n;
  var ENOTTY = 25n;
  var ABORT_KINDS = ["abort", "stack overflow", "heap overflow", "type overflow", "table overflow"];
  var scratch = new DataView(new ArrayBuffer(8));
  function split(value) {
    scratch.setFloat64(0, Math.abs(value));
    const bits = scratch.getBigUint64(0);
    const exponent = Number(bits >> 52n);
    const fraction = bits & 0xfffffffffffffn;
    const mantissa = exponent === 0 ? fraction : fraction | 1n << 52n;
    return [value < 0 ? -mantissa : mantissa, (exponent === 0 ? 1 : exponent) - 1075];
  }
  function fused(a, b, c, precision, lowest, highest) {
    if (!Number.isFinite(a) || !Number.isFinite(b) || Number.isNaN(c) || a === 0 || b === 0) return a * b + c;
    if (!Number.isFinite(c)) return c;
    const [first, firstScale] = split(a);
    const [second, secondScale] = split(b);
    const [third, thirdScale] = split(c);
    const scale = Math.min(firstScale + secondScale, thirdScale);
    const exact = (first * second << BigInt(firstScale + secondScale - scale)) + (third << BigInt(thirdScale - scale));
    if (exact === 0n) return c === 0 ? a * b + c : 0;
    let size = exact < 0n ? -exact : exact;
    const length = size.toString(2).length;
    const unit = Math.max(length - precision + scale, lowest);
    const dropped = unit - scale;
    if (dropped > 0) {
      const rest = size & (1n << BigInt(dropped)) - 1n;
      const half = 1n << BigInt(dropped - 1);
      size >>= BigInt(dropped);
      if (rest > half || rest === half && (size & 1n) === 1n) size += 1n;
    } else {
      size <<= BigInt(-dropped);
    }
    const top = size.toString(2).length - 1 + unit;
    const result = top > highest ? Infinity : Number(size) * 2 ** unit;
    return exact < 0n ? -result : result;
  }
  var ExitStatus = class extends Error {
    constructor(status) {
      super(`exit ${status}`);
      this.status = status;
    }
  };
  var Aborted = class extends Error {
    constructor(kind) {
      super(`aborted: ${ABORT_KINDS[kind] ?? kind}`);
      this.kind = kind;
    }
  };
  var Unsupported = class extends Error {
    constructor(text) {
      super(`unsupported: ${text}`);
      this.text = text;
    }
  };
  var STAYS = /* @__PURE__ */ new Set([
    "clock_gettime",
    "getrandom",
    "exit_group",
    "exit",
    "sched_yield",
    "sched_getaffinity",
    "getpid",
    "gettid",
    "gettimeofday",
    "nanosleep",
    "clock_nanosleep"
  ]);
  var BY_DESCRIPTOR = /* @__PURE__ */ new Set([
    "write",
    "read",
    "readv",
    "writev",
    "preadv",
    "pwritev",
    "pread64",
    "pwrite64",
    "ioctl_tiocgwinsz",
    "ioctl_tcgets",
    "ioctl_fionread",
    "ioctl_fionbio",
    "fcntl_getfl",
    "lseek",
    "fstat",
    "ftruncate",
    "fsync",
    "fdatasync",
    "getdents64",
    "fchdir"
  ]);
  function createHost(io, options = {}) {
    let memory = options.memory ?? null;
    const processors = options.spawn ? Math.max(1, Math.min(64, options.processors ?? 1)) : 1;
    let nonblocking = false;
    const noWait = options.stdin === "nowait";
    const programArguments = options.args ?? ["program"];
    const variables = Array.isArray(options.env) ? options.env : Object.entries(options.env ?? {}).map(([name, value]) => `${name}=${value}`);
    const missing = /* @__PURE__ */ new Set();
    const decoder2 = new TextDecoder();
    const bytes = (pointer, size) => new Uint8Array(memory.buffer, Number(pointer & 0xffffffffn), Number(size));
    const view = () => new DataView(memory.buffer);
    const at = (pointer) => Number(pointer & 0xffffffffn);
    const files = new Files(options.files ?? {}, options.onFile ?? (() => {
    }));
    for (const folder of options.folders ?? []) files.addFolder(folder);
    const streams = new Streams(files);
    const access = { bytes, view, at, describe: (fd) => streams.describe(fd) };
    const stream = streamCalls(streams, access, io);
    function vectored(buffers, count, move) {
      let total = 0n;
      for (let index = 0; index < Number(count); index += 1) {
        const entry = at(buffers) + index * 16;
        const pointer = view().getBigUint64(entry, true);
        const size = view().getBigUint64(entry + 8, true);
        if (size === 0n) continue;
        const moved = move(pointer, size);
        if (moved < 0n) return total > 0n ? total : moved;
        total += moved;
        if (moved < size) break;
      }
      return total;
    }
    const sys = {
      write(fd, pointer, size) {
        return stream.write(fd, bytes(pointer, size).slice());
      },
      report(pointer, size) {
        return stream.write(2n, bytes(pointer, size).slice());
      },
      read(fd, pointer, size) {
        if (files.has(Number(fd))) return files.read(Number(fd), bytes(pointer, size));
        const source = streams.get(Number(fd));
        if (source && source.kind === "reader") {
          const chunk = streams.take(Number(fd), Number(size));
          if (!(chunk instanceof Uint8Array)) return chunk;
          bytes(pointer, BigInt(chunk.length)).set(chunk);
          return BigInt(chunk.length);
        }
        if (!source || source.kind !== "in") return -EBADF3;
        if (size === 0n) return 0n;
        const got = io.read(Number(size), !nonblocking && !noWait);
        if (got === null) return noWait ? 0n : -EAGAIN2;
        bytes(pointer, BigInt(got.length)).set(got);
        return BigInt(got.length);
      },
      readv(fd, buffers, count) {
        return vectored(buffers, count, (pointer, size) => sys.read(fd, pointer, size));
      },
      writev(fd, buffers, count) {
        return vectored(buffers, count, (pointer, size) => sys.write(fd, pointer, size));
      },
      preadv(fd, buffers, count, offset) {
        let position = offset;
        return vectored(buffers, count, (pointer, size) => {
          const moved = sys.pread64(fd, pointer, size, position);
          if (moved > 0n) position += moved;
          return moved;
        });
      },
      pwritev(fd, buffers, count, offset) {
        let position = offset;
        return vectored(buffers, count, (pointer, size) => {
          const moved = sys.pwrite64(fd, pointer, size, position);
          if (moved > 0n) position += moved;
          return moved;
        });
      },
      open(path, flags, mode, size) {
        return sys.openat(0xffffff9cn, path, flags, mode, size);
      },
      clock_gettime(clock, pointer) {
        const nanos = Number(clock) === 0 ? io.realtime() : io.monotonic();
        const data = view();
        data.setBigInt64(at(pointer), nanos / 1000000000n, true);
        data.setBigInt64(at(pointer) + 8, nanos % 1000000000n, true);
        return 0n;
      },
      poll(pointer, count, timeout) {
        const data = view();
        const wait = Number(BigInt.asIntN(32, timeout));
        let ready = 0;
        let wantsInput = false;
        for (let index = 0; index < Number(count); index += 1) {
          const entry = at(pointer) + index * 8;
          const fd = data.getInt32(entry, true);
          const events = data.getInt16(entry + 4, true);
          let seen = 0;
          const source = streams.get(fd);
          if (source && source.kind === "in") {
            if (events & 1) wantsInput = true;
          } else if (fd >= 0) {
            seen = streams.ready(fd, events, () => false);
          }
          data.setInt16(entry + 6, seen, true);
          if (seen) ready += 1;
        }
        if (wantsInput) {
          const has = io.waitInput(ready > 0 ? 0 : wait);
          if (has) {
            for (let index = 0; index < Number(count); index += 1) {
              const entry = at(pointer) + index * 8;
              const source = streams.get(data.getInt32(entry, true));
              if (source && source.kind === "in" && data.getInt16(entry + 4, true) & 1) {
                if (data.getInt16(entry + 6, true) === 0) ready += 1;
                data.setInt16(entry + 6, data.getInt16(entry + 6, true) | 1, true);
              }
            }
          }
        } else if (ready === 0 && wait > 0) {
          io.sleep(BigInt(wait) * 1000000n);
        }
        return BigInt(ready);
      },
      ppoll(pointer, count, timespec) {
        let timeout = 0xffffffffn;
        if (timespec !== 0n) {
          const data = view();
          const nanos = data.getBigInt64(at(timespec), true) * 1000000000n + data.getBigInt64(at(timespec) + 8, true);
          timeout = (nanos + 999999n) / 1000000n;
        }
        return sys.poll(pointer, count, timeout);
      },
      getrandom(pointer, size) {
        io.random(bytes(pointer, size));
        return size;
      },
      exit_group(status) {
        throw new ExitStatus(Number(status & 0xffn));
      },
      exit(status) {
        throw new ExitStatus(Number(status & 0xffn));
      },
      ioctl_tiocgwinsz(fd, request, pointer) {
        if (!streams.has(Number(fd))) return -EBADF3;
        if (!stream.terminal(fd)) return -ENOTTY;
        const size = io.size();
        if (size === null) return -ENOTTY;
        const data = view();
        data.setUint16(at(pointer), size.rows, true);
        data.setUint16(at(pointer) + 2, size.columns, true);
        data.setUint16(at(pointer) + 4, 0, true);
        data.setUint16(at(pointer) + 6, 0, true);
        return 0n;
      },
      ioctl_tcgets(fd, request, pointer) {
        if (!streams.has(Number(fd))) return -EBADF3;
        if (!stream.terminal(fd)) return -ENOTTY;
        if (io.size() === null) return -ENOTTY;
        bytes(pointer, 36n).fill(0);
        return 0n;
      },
      ioctl_fionread(fd, request, pointer) {
        const source = streams.get(Number(fd));
        if (!source || source.kind !== "in") return -EBADF3;
        view().setInt32(at(pointer), io.pending(), true);
        return 0n;
      },
      ioctl_fionbio(fd, request, pointer) {
        const source = streams.get(Number(fd));
        if (!source || source.kind !== "in") return 0n;
        nonblocking = view().getInt32(at(pointer), true) !== 0;
        return 0n;
      },
      fcntl_getfl(fd) {
        if (!streams.has(Number(fd))) return -EBADF3;
        const source = streams.get(Number(fd));
        return nonblocking && source && source.kind === "in" ? 0o4002n : 2n;
      },
      sched_yield() {
        return 0n;
      },
      sched_getaffinity(pid, size, pointer) {
        if (size < 8n) return -EINVAL3;
        const mask = bytes(pointer, 8n);
        mask.fill(0);
        for (let index = 0; index < processors; index += 1) mask[index >> 3] |= 1 << (index & 7);
        return 8n;
      },
      getpid() {
        return 1n;
      },
      gettid() {
        return 1n;
      },
      ...fileCalls(files, access),
      ...stream.calls
    };
    const rattle = {
      abort(kind) {
        throw new Aborted(kind);
      },
      trap(pointer, size) {
        const text = decoder2.decode(new Uint8Array(memory.buffer, pointer >>> 0, size >>> 0).slice());
        throw new Unsupported(text);
      },
      remainder(a, b) {
        return a % b;
      },
      fused(a, b, c) {
        return fused(a, b, c, 53, -1074, 1023);
      },
      fused_single(a, b, c) {
        return fused(a, b, c, 24, -149, 127);
      },
      spawn(entry, argument, region, size) {
        return options.spawn ? options.spawn(entry, argument, region, size) : 0;
      }
    };
    const untouched = (fd) => fd >= 0 && fd <= 2 && options.untouched(fd);
    function stays(name, args) {
      if (STAYS.has(name)) return true;
      if (name === "report") return untouched(2);
      if (BY_DESCRIPTOR.has(name)) return untouched(Number(BigInt.asIntN(32, args[0])));
      if (name === "poll" || name === "ppoll") {
        const data = view();
        for (let index = 0; index < Number(args[1]); index += 1) {
          const fd = data.getInt32(at(args[0]) + index * 8, true);
          if (fd >= 0 && !untouched(fd)) return false;
        }
        return true;
      }
      if (name === "select" || name === "pselect6") return args[0] <= 3n && untouched(0) && untouched(1) && untouched(2);
      return false;
    }
    function imports(module) {
      const table = {};
      for (const entry of WebAssembly.Module.imports(module)) {
        if (entry.module !== "sys") continue;
        const handler = sys[entry.name];
        if (handler && options.remote) {
          table[entry.name] = (...args) => stays(entry.name, args) ? handler(...args) : options.remote(entry.name, args);
        } else if (handler) {
          table[entry.name] = handler;
        } else {
          table[entry.name] = () => {
            if (!missing.has(entry.name)) {
              missing.add(entry.name);
              io.stderr(new TextEncoder().encode(`rattle-wasm host: system call ${entry.name} is not provided
`));
            }
            return -ENOSYS;
          };
        }
      }
      return memory ? { rattle, sys: table, env: { memory } } : { rattle, sys: table };
    }
    function writeInputs(instance) {
      const bounds = instance.exports.rattle_inputs;
      const map = instance.exports.rattle_map;
      if (!bounds || !map) return;
      const encoder2 = new TextEncoder();
      const texts = [...programArguments, ...variables].map((text) => encoder2.encode(`${text}\0`));
      const argumentBytes = texts.slice(0, programArguments.length).reduce((sum, text) => sum + text.length, 0);
      const stringBytes = texts.reduce((sum, text) => sum + text.length, 0);
      const pointersAt = stringBytes + 7 & ~7;
      const argvBytes = 8 * (programArguments.length + 1);
      const envpBytes = 8 * (variables.length + 1);
      const base = Number(map(BigInt(pointersAt + argvBytes + envpBytes)));
      if (base === 0) return;
      const data = view();
      const target = new Uint8Array(memory.buffer);
      let offset = base;
      let slot = base + pointersAt;
      texts.forEach((text, index) => {
        if (index === programArguments.length) slot += 8;
        target.set(text, offset);
        data.setBigUint64(slot, BigInt(offset), true);
        offset += text.length;
        slot += 8;
      });
      const starts = [
        base,
        base + argumentBytes,
        base + stringBytes,
        base + pointersAt,
        base + pointersAt + argvBytes,
        base + pointersAt + argvBytes + envpBytes
      ];
      starts.forEach((start, index) => data.setBigUint64(bounds.value + index * 8, BigInt(start), true));
    }
    function bind(instance) {
      memory = instance.exports.memory ?? memory;
      if (instance.exports.rattle_init) instance.exports.rattle_init();
      writeInputs(instance);
    }
    return { imports, bind, missing, files, streams, calls: sys };
  }
  function stopped(error) {
    if (error instanceof ExitStatus) return { status: error.status, reason: "exit" };
    if (error instanceof Aborted) return { status: 132, reason: error.message };
    if (error instanceof Unsupported) return { status: 133, reason: error.message };
    if (error instanceof RangeError && /call stack|recursion/i.test(error.message)) {
      return { status: 132, reason: "aborted: stack overflow (the engine's own stack)" };
    }
    if (error instanceof WebAssembly.RuntimeError) return { status: 133, reason: `trap: ${error.message}`, error };
    throw error;
  }
  function run(instance, host) {
    host.bind(instance);
    try {
      return { status: instance.exports._start() & 255, reason: "returned" };
    } catch (error) {
      return stopped(error);
    }
  }

  // host/threads.mjs
  var MOST_THREADS = 64;
  var SLOT_INTS = 8;
  var FREED = 1 + MOST_THREADS * SLOT_INTS;
  var REPLACED = FREED + 1;
  function isThreaded(module) {
    return WebAssembly.Module.imports(module).some((entry) => entry.kind === "memory");
  }

  // src/rattle.mjs
  var LIBRARY = ["core", "os", "access", "global", "alloc", "heap", "std"];
  var DEPENDENCIES = ["core", "access", "alloc", "os", "std"];
  var CRATE = "main";
  var encoder = new TextEncoder();
  var decoder = new TextDecoder();
  function joinBytes(chunks) {
    const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
    const joined = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      joined.set(chunk, offset);
      offset += chunk.length;
    }
    return joined;
  }
  function makeIo(input) {
    let pending = input;
    const stdout = [];
    const stderr = [];
    const clock = typeof performance !== "undefined" ? () => performance.now() : () => Date.now();
    const start = BigInt(Date.now()) * 1000000n - BigInt(Math.round(clock() * 1e6));
    return {
      stdout: (chunk) => stdout.push(chunk.slice()),
      stderr: (chunk) => stderr.push(chunk.slice()),
      read(limit) {
        const taken = pending.subarray(0, limit);
        pending = pending.subarray(taken.length);
        return taken.slice();
      },
      pending: () => pending.length,
      waitInput: () => true,
      realtime: () => BigInt(Date.now()) * 1000000n,
      monotonic: () => start + BigInt(Math.round(clock() * 1e6)),
      sleep(nanos) {
        const until = clock() + Math.min(Number(nanos) / 1e6, 1e3);
        while (clock() < until) ;
      },
      random(target) {
        for (let offset = 0; offset < target.length; offset += 65536) {
          crypto.getRandomValues(target.subarray(offset, offset + 65536));
        }
      },
      size: () => null,
      text: () => ({ stdout: decoder.decode(joinBytes(stdout)), stderr: decoder.decode(joinBytes(stderr)) })
    };
  }
  function runModule(module, { args, files = {}, input = new Uint8Array(0), env = {} }) {
    const io = makeIo(input);
    const host = createHost(io, { args, env, files, stdin: "nowait" });
    const instance = new WebAssembly.Instance(module, host.imports(module));
    const outcome = run(instance, host);
    return { ...outcome, ...io.text(), files: host.files.files };
  }
  var Compiler = class {
    constructor({ frontEnd, generator, library }) {
      this.frontEnd = frontEnd;
      this.generator = generator;
      this.library = library;
    }
    mir(code) {
      const source = `${CRATE}.rt`;
      const files = { [source]: encoder.encode(code) };
      const args = ["rattle", "mir", "--library-crates", LIBRARY.join(","), "--crate-name", CRATE, "--output", `${CRATE}.rtm`];
      for (const name of DEPENDENCIES) {
        files[`${name}.rti`] = this.library[`${name}.rti`];
        files[`${name}.rtc`] = this.library[`${name}.rtc`];
        args.push("--interface", `${name}.rti`, "--codegen-interface", `${name}.rtc`);
      }
      args.push(source);
      const started = Date.now();
      const outcome = runModule(this.frontEnd, { args, files });
      const mir = outcome.files.get(`${CRATE}.rtm`);
      return {
        mir: outcome.status === 0 && mir ? mir : null,
        diagnostics: (outcome.stderr + outcome.stdout).trim(),
        failure: outcome.reason === "returned" || outcome.reason === "exit" ? null : outcome.reason,
        status: outcome.status,
        milliseconds: Date.now() - started
      };
    }
    wasm(mir) {
      const files = { [`${CRATE}.rtm`]: mir };
      const inputs = [];
      for (const name of LIBRARY) {
        files[`${name}.rtm`] = this.library[`${name}.rtm`];
        inputs.push(`${name}.rtm`);
      }
      inputs.push(`${CRATE}.rtm`);
      const started = Date.now();
      const outcome = runModule(this.generator, {
        args: ["rattle-wasm", "--crate-name", CRATE, "--output", `${CRATE}.wasm`, ...inputs],
        files
      });
      const wasm = outcome.files.get(`${CRATE}.wasm`);
      return {
        wasm: outcome.status === 0 && wasm ? wasm : null,
        report: (outcome.stderr + outcome.stdout).trim(),
        failure: outcome.reason === "returned" || outcome.reason === "exit" ? null : outcome.reason,
        status: outcome.status,
        milliseconds: Date.now() - started
      };
    }
    compile(code) {
      const front = this.mir(code);
      if (!front.mir) {
        const errors = [front.diagnostics, front.failure && `rattle: ${front.failure}`].filter(Boolean);
        return { wasm: null, errors: errors.length ? errors : ["rattle: the compiler wrote no MIR"], timings: { mir: front.milliseconds } };
      }
      const back = this.wasm(front.mir);
      const timings = { mir: front.milliseconds, wasm: back.milliseconds };
      if (!back.wasm) {
        const errors = [back.report, back.failure && `rattle-wasm: ${back.failure}`].filter(Boolean);
        return { wasm: null, errors, timings };
      }
      return { wasm: back.wasm, errors: [], warnings: front.diagnostics, report: back.report, timings };
    }
    execute(wasm, input = "", args = []) {
      const module = new WebAssembly.Module(wasm);
      if (isThreaded(module)) {
        return {
          output: "",
          errors: ["rattle-wasm: this program starts threads, which need shared memory, and this page is not cross-origin isolated, so threads are not available here"],
          exitCode: 1
        };
      }
      const started = Date.now();
      const outcome = runModule(module, { args: [CRATE, ...args], input: encoder.encode(input) });
      const stopped2 = outcome.reason === "returned" || outcome.reason === "exit" ? "" : `
rattle-wasm: ${outcome.reason}`;
      return {
        output: outcome.stdout,
        stderr: outcome.stderr + stopped2,
        exitCode: outcome.status,
        milliseconds: Date.now() - started
      };
    }
    run(code, input = "", args = []) {
      const compiled = this.compile(code);
      if (!compiled.wasm) return { output: "", errors: compiled.errors, exitCode: 1, timings: compiled.timings };
      const result = this.execute(compiled.wasm, input, args);
      if (result.errors) return { ...result, timings: compiled.timings };
      return {
        output: result.output,
        stderr: result.stderr,
        errors: [],
        exitCode: result.exitCode,
        warnings: compiled.warnings,
        timings: { ...compiled.timings, run: result.milliseconds }
      };
    }
  };
  var ASSETS = [
    "rattle.wasm",
    "rattle-wasm.wasm",
    ...LIBRARY.flatMap((name) => [`lib/${name}.rti`, `lib/${name}.rtc`, `lib/${name}.rtm`])
  ];
  async function createCompiler({ baseUrl, fetchBytes }) {
    const load = fetchBytes ?? (async (path) => {
      const response = await fetch(new URL(path, baseUrl));
      if (!response.ok) throw new Error(`could not load ${path}: ${response.status}`);
      return new Uint8Array(await response.arrayBuffer());
    });
    const [frontEndBytes, generatorBytes, ...libraryBytes] = await Promise.all(ASSETS.map((path) => load(path)));
    const library = {};
    ASSETS.slice(2).forEach((path, index) => {
      library[path.slice(4)] = libraryBytes[index];
    });
    const [frontEnd, generator] = await Promise.all([
      WebAssembly.compile(frontEndBytes),
      WebAssembly.compile(generatorBytes)
    ]);
    return new Compiler({ frontEnd, generator, library });
  }
  return __toCommonJS(global_exports);
})();
