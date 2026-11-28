"use strict";

(function initRelationsModule(root) {
  const SCHEMA_VERSION = 1;
  const PLUGIN_DATA_ID = "zotero-position-links";
  const MAX_LABEL_LENGTH = 500;

  class RelationError extends Error {
    constructor(code, message, details = undefined) {
      super(message);
      this.name = "RelationError";
      this.code = code;
      if (details && typeof details === "object") {
        Object.assign(this, details);
      }
    }
  }

  function isPlainObject(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return false;
    }
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  }

  function normalizeKeyString(value, fieldName, { optional = false } = {}) {
    if (value === undefined || value === null) {
      if (optional) {
        return undefined;
      }
      throw new RelationError("INVALID_ENDPOINT", `缺少端点字段 ${fieldName}`);
    }
    if (typeof value !== "string") {
      throw new RelationError("INVALID_ENDPOINT", `端点字段 ${fieldName} 必须是字符串`);
    }
    const trimmed = value.trim();
    if (!trimmed) {
      throw new RelationError("INVALID_ENDPOINT", `端点字段 ${fieldName} 不能为空`);
    }
    if (/[\r\n\t\0]/.test(trimmed)) {
      throw new RelationError("INVALID_ENDPOINT", `端点字段 ${fieldName} 含非法控制字符`);
    }
    return trimmed;
  }

  function normalizePageLabel(value) {
    if (value === undefined || value === null) {
      return undefined;
    }
    if (typeof value !== "string") {
      throw new RelationError("INVALID_ENDPOINT", "端点字段 pageLabel 必须是字符串");
    }
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed.slice(0, 64) : undefined;
  }

  function normalizeAnchorType(value, hasAnnotationKey) {
    if (value === undefined || value === null || value === "") {
      return hasAnnotationKey ? "annotation" : "page";
    }
    if (typeof value !== "string") {
      throw new RelationError("INVALID_ENDPOINT", "端点字段 anchorType 必须是字符串");
    }
    const trimmed = value.trim();
    const allowed = hasAnnotationKey
      ? ["annotation", "highlight", "underline", "image", "ink", "note", "text"]
      : ["page"];
    if (!allowed.includes(trimmed)) {
      throw new RelationError("INVALID_ENDPOINT", `不支持的端点类型: ${trimmed}`);
    }
    return trimmed;
  }

  function normalizeEndpoint(raw) {
    if (!isPlainObject(raw)) {
      throw new RelationError("INVALID_ENDPOINT", "端点必须是对象");
    }
    const { libraryID, attachmentKey, annotationKey, pageIndex, pageLabel, anchorType } = raw;
    if (!Number.isInteger(libraryID) || libraryID <= 0) {
      throw new RelationError("INVALID_ENDPOINT", "端点 libraryID 必须是正整数");
    }
    const normAttachmentKey = normalizeKeyString(attachmentKey, "attachmentKey");
    const normAnnotationKey = normalizeKeyString(annotationKey, "annotationKey", { optional: true });
    if (!Number.isInteger(pageIndex) || pageIndex < 0) {
      throw new RelationError("INVALID_ENDPOINT", "端点 pageIndex 必须是从 0 开始的非负整数");
    }
    const normPageLabel = normalizePageLabel(pageLabel);
    const normAnchorType = normalizeAnchorType(anchorType, Boolean(normAnnotationKey));

    const normalized = {
      libraryID,
      attachmentKey: normAttachmentKey,
      pageIndex,
    };
    if (normAnnotationKey !== undefined) {
      normalized.annotationKey = normAnnotationKey;
    }
    if (normPageLabel !== undefined) {
      normalized.pageLabel = normPageLabel;
    }
    if (anchorType !== undefined && anchorType !== null && anchorType !== "") {
      normalized.anchorType = normAnchorType;
    }
    return normalized;
  }

  function endpointIdentityKey(endpoint) {
    const ep = normalizeEndpoint(endpoint);
    if (ep.annotationKey) {
      return `ann:${ep.libraryID}:${ep.attachmentKey}:${ep.annotationKey}`;
    }
    return `page:${ep.libraryID}:${ep.attachmentKey}:${ep.pageIndex}`;
  }

  function sameEndpointIdentity(a, b) {
    return endpointIdentityKey(a) === endpointIdentityKey(b);
  }

  function canonicalEdgePairKey(a, b) {
    const keyA = endpointIdentityKey(a);
    const keyB = endpointIdentityKey(b);
    return keyA < keyB ? `${keyA}<->${keyB}` : `${keyB}<->${keyA}`;
  }

  function normalizeLabel(label) {
    if (label === undefined || label === null) {
      return "";
    }
    if (typeof label !== "string") {
      throw new RelationError("INVALID_LABEL", "关系说明必须是字符串");
    }
    const collapsed = label.replace(/[\r\n]+/g, " ").trim();
    if (collapsed.length > MAX_LABEL_LENGTH) {
      throw new RelationError("INVALID_LABEL", `关系说明长度不能超过 ${MAX_LABEL_LENGTH} 个字符`);
    }
    return collapsed;
  }

  function cloneEndpoint(ep) {
    const copy = {
      libraryID: ep.libraryID,
      attachmentKey: ep.attachmentKey,
      pageIndex: ep.pageIndex,
    };
    if (ep.annotationKey !== undefined) {
      copy.annotationKey = ep.annotationKey;
    }
    if (ep.pageLabel !== undefined) {
      copy.pageLabel = ep.pageLabel;
    }
    if (ep.anchorType !== undefined) {
      copy.anchorType = ep.anchorType;
    }
    return copy;
  }

  function cloneEdge(edge) {
    return {
      id: edge.id,
      a: cloneEndpoint(edge.a),
      b: cloneEndpoint(edge.b),
      label: edge.label,
      createdAt: edge.createdAt,
      updatedAt: edge.updatedAt,
    };
  }

  function generateId() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    const rand = () => Math.floor((1 + Math.random()) * 0x10000).toString(16).slice(1);
    return `${rand()}${rand()}-${rand()}-4${rand().slice(1)}-a${rand().slice(1)}-${rand()}${rand()}${rand()}`;
  }

  function canonicalizeEndpoints(rawA, rawB) {
    const epA = normalizeEndpoint(rawA);
    const epB = normalizeEndpoint(rawB);
    const keyA = endpointIdentityKey(epA);
    const keyB = endpointIdentityKey(epB);
    if (keyA === keyB) {
      throw new RelationError("SELF_LINK", "不能将同一批注或同一页面与自身建立关联");
    }
    return keyA < keyB ? [epA, epB] : [epB, epA];
  }

  function parseAndValidateDocument(rawContent, errorPrefix = "关联数据文件") {
    let parsed = rawContent;
    if (typeof rawContent === "string") {
      try {
        parsed = JSON.parse(rawContent);
      } catch (err) {
        throw new RelationError(
          "CORRUPT_DATA",
          `${errorPrefix} JSON 解析失败：${err.message}`,
          { cause: err }
        );
      }
    }
    if (!isPlainObject(parsed)) {
      throw new RelationError("INVALID_SCHEMA", `${errorPrefix}顶层结构必须是对象`);
    }
    if (!Number.isInteger(parsed.schemaVersion)) {
      throw new RelationError("INVALID_SCHEMA", `${errorPrefix}缺少有效的 schemaVersion`);
    }
    if (parsed.schemaVersion !== SCHEMA_VERSION) {
      throw new RelationError(
        "UNSUPPORTED_SCHEMA_VERSION",
        `${errorPrefix}版本不受支持：schemaVersion=${parsed.schemaVersion}（当前仅支持 ${SCHEMA_VERSION}）`
      );
    }
    if (parsed.plugin !== undefined && parsed.plugin !== PLUGIN_DATA_ID) {
      throw new RelationError("INVALID_SCHEMA", `${errorPrefix} plugin 标识不匹配`);
    }
    if (!Array.isArray(parsed.edges)) {
      throw new RelationError("INVALID_SCHEMA", `${errorPrefix} edges 字段必须是数组`);
    }

    const seenIds = new Set();
    const seenPairs = new Set();
    const validatedEdges = [];

    for (let i = 0; i < parsed.edges.length; i++) {
      const item = parsed.edges[i];
      if (!isPlainObject(item)) {
        throw new RelationError("INVALID_SCHEMA", `${errorPrefix}第 ${i + 1} 条关系不是对象`);
      }
      if (typeof item.id !== "string" || item.id.trim().length === 0) {
        throw new RelationError("INVALID_SCHEMA", `${errorPrefix}第 ${i + 1} 条关系缺少有效 id`);
      }
      const id = item.id.trim();
      if (seenIds.has(id)) {
        throw new RelationError("INVALID_SCHEMA", `${errorPrefix}存在重复关系 id: ${id}`);
      }
      seenIds.add(id);

      let canonicalPair;
      try {
        canonicalPair = canonicalizeEndpoints(item.a, item.b);
      } catch (err) {
        throw new RelationError(
          "INVALID_SCHEMA",
          `${errorPrefix}第 ${i + 1} 条关系端点无效：${err.message}`,
          { cause: err }
        );
      }

      const pairKey = canonicalEdgePairKey(canonicalPair[0], canonicalPair[1]);
      if (seenPairs.has(pairKey)) {
        throw new RelationError("INVALID_SCHEMA", `${errorPrefix}存在重复的无向端点对`);
      }
      seenPairs.add(pairKey);

      let label;
      try {
        label = normalizeLabel(item.label ?? "");
      } catch (err) {
        throw new RelationError(
          "INVALID_SCHEMA",
          `${errorPrefix}第 ${i + 1} 条关系说明无效：${err.message}`,
          { cause: err }
        );
      }

      const nowIso = new Date().toISOString();
      const createdAt =
        typeof item.createdAt === "string" && item.createdAt.trim()
          ? item.createdAt.trim()
          : nowIso;
      const updatedAt =
        typeof item.updatedAt === "string" && item.updatedAt.trim()
          ? item.updatedAt.trim()
          : createdAt;

      validatedEdges.push({
        id,
        a: canonicalPair[0],
        b: canonicalPair[1],
        label,
        createdAt,
        updatedAt,
      });
    }

    return validatedEdges;
  }

  function serializeDocument(edges, now = new Date()) {
    return (
      JSON.stringify(
        {
          schemaVersion: SCHEMA_VERSION,
          plugin: PLUGIN_DATA_ID,
          updatedAt: now.toISOString(),
          edges: edges.map((edge) => cloneEdge(edge)),
        },
        null,
        2
      ) + "\n"
    );
  }

  function createNodeIoDriver() {
    if (typeof require !== "function") {
      throw new RelationError("STORAGE_UNAVAILABLE", "当前环境未注入文件存储驱动");
    }
    const fs = require("node:fs/promises");
    const path = require("node:path");
    return {
      dirname(filePath) {
        return path.dirname(filePath);
      },
      async ensureDir(dirPath) {
        await fs.mkdir(dirPath, { recursive: true });
      },
      async exists(targetPath) {
        try {
          await fs.access(targetPath);
          return true;
        } catch (err) {
          if (err.code === "ENOENT") return false;
          throw err;
        }
      },
      async readText(targetPath) {
        return fs.readFile(targetPath, "utf8");
      },
      async writeText(targetPath, content) {
        await fs.writeFile(targetPath, content, "utf8");
      },
      async move(srcPath, destPath) {
        await fs.rename(srcPath, destPath);
      },
      async remove(targetPath) {
        await fs.rm(targetPath, { force: true });
      },
    };
  }

  class JsonFileStorage {
    constructor({ filePath, backupPath, io } = {}) {
      if (typeof filePath !== "string" || !filePath.trim()) {
        throw new RelationError("STORAGE_CONFIG_ERROR", "JsonFileStorage 需要有效的 filePath");
      }
      this.filePath = filePath;
      this.backupPath = backupPath || `${filePath}.bak`;
      this._io = io || createNodeIoDriver();
      this._counter = 0;
    }

    _nextTempPath(basePath) {
      this._counter += 1;
      const token = `${Date.now()}-${this._counter}-${Math.random().toString(16).slice(2, 8)}`;
      return `${basePath}.tmp-${token}`;
    }

    async read() {
      if (!(await this._io.exists(this.filePath))) {
        return null;
      }
      return this._io.readText(this.filePath);
    }

    async readBackup() {
      if (!(await this._io.exists(this.backupPath))) {
        return null;
      }
      return this._io.readText(this.backupPath);
    }

    async preserveCorrupt() {
      if (!(await this._io.exists(this.filePath))) {
        return null;
      }
      const stamp = new Date().toISOString().replace(/[:.]/g, "-");
      const corruptPath = `${this.filePath}.corrupt-${stamp}`;
      const raw = await this._io.readText(this.filePath);
      const tmpCorrupt = this._nextTempPath(corruptPath);
      try {
        await this._io.writeText(tmpCorrupt, raw);
        await this._io.move(tmpCorrupt, corruptPath);
      } catch (err) {
        try {
          await this._io.remove(tmpCorrupt);
        } catch {
          // Ignore temp cleanup error
        }
        throw err;
      }
      return corruptPath;
    }

    async writeAtomic(serialized, options = {}) {
      if (typeof serialized !== "string") {
        throw new RelationError("STORAGE_WRITE_ERROR", "writeAtomic 仅接受序列化后的 JSON 字符串");
      }
      const dir = this._io.dirname(this.filePath);
      await this._io.ensureDir(dir);

      const tmpPrimary = this._nextTempPath(this.filePath);
      let tmpBackup = null;

      try {
        await this._io.writeText(tmpPrimary, serialized);

        if (!options.skipBackup && (await this._io.exists(this.filePath))) {
          const previousRaw = await this._io.readText(this.filePath);
          // Never rotate an externally damaged primary over the last valid backup.
          parseAndValidateDocument(previousRaw, "上次关联数据文件");
          tmpBackup = this._nextTempPath(this.backupPath);
          await this._io.writeText(tmpBackup, previousRaw);
          await this._io.move(tmpBackup, this.backupPath);
          tmpBackup = null;
        }

        await this._io.move(tmpPrimary, this.filePath);
      } catch (err) {
        try {
          await this._io.remove(tmpPrimary);
        } catch {
          // Ignore temp cleanup error
        }
        if (tmpBackup) {
          try {
            await this._io.remove(tmpBackup);
          } catch {
            // Ignore temp cleanup error
          }
        }
        throw err;
      }
    }
  }

  class RelationStore {
    constructor({ storage, idGenerator = generateId, now = () => new Date() } = {}) {
      if (!storage || typeof storage.read !== "function" || typeof storage.writeAtomic !== "function") {
        throw new RelationError("STORAGE_CONFIG_ERROR", "RelationStore 需要提供 read/writeAtomic 存储接口");
      }
      this._storage = storage;
      this._idGenerator = idGenerator;
      this._now = now;
      this._edges = [];
      this._loaded = false;
      this._loadError = null;
      this._mutationQueue = Promise.resolve();
      this._listeners = new Set();
    }

    get isLoaded() {
      return this._loaded;
    }

    get lastLoadError() {
      return this._loadError;
    }

    subscribe(listener) {
      if (typeof listener !== "function") {
        throw new TypeError("listener must be a function");
      }
      this._listeners.add(listener);
      return () => {
        this._listeners.delete(listener);
      };
    }

    _emitChange(change) {
      for (const listener of Array.from(this._listeners)) {
        try {
          listener(change);
        } catch {
          // Listener errors must not break store persistence
        }
      }
    }

    _ensureLoaded() {
      if (!this._loaded) {
        if (this._loadError) {
          throw this._loadError;
        }
        throw new RelationError("STORE_NOT_LOADED", "关联存储尚未加载完成");
      }
    }

    _enqueueMutation(taskFn) {
      const run = this._mutationQueue.then(() => taskFn());
      this._mutationQueue = run.catch(() => undefined);
      return run;
    }

    load() {
      return this._enqueueMutation(() => this._load());
    }

    async _load() {
      try {
        const raw = await this._storage.read();
        if (raw === null || raw === undefined) {
          this._edges = [];
          this._loaded = true;
          this._loadError = null;
          return this.getAllEdges();
        }
        const validated = parseAndValidateDocument(raw, "关联数据文件");
        this._edges = validated;
        this._loaded = true;
        this._loadError = null;
        return this.getAllEdges();
      } catch (err) {
        this._loaded = false;
        this._loadError = err;
        throw err;
      }
    }

    recoverFromBackup() {
      return this._enqueueMutation(() => this._recoverFromBackup());
    }

    async _recoverFromBackup() {
      if (typeof this._storage.readBackup !== "function") {
        throw new RelationError("BACKUP_UNAVAILABLE", "当前存储不支持备份恢复");
      }
      const backupRaw = await this._storage.readBackup();
      if (backupRaw === null || backupRaw === undefined) {
        throw new RelationError("BACKUP_UNAVAILABLE", "未找到可用的上一份有效备份文件（.bak）");
      }
      const recoveredEdges = parseAndValidateDocument(backupRaw, "备份关联数据文件");
      let corruptPath = null;
      if (typeof this._storage.preserveCorrupt === "function") {
        corruptPath = await this._storage.preserveCorrupt();
      }
      const serialized = serializeDocument(recoveredEdges, this._now());
      await this._storage.writeAtomic(serialized, { skipBackup: true });
      this._edges = recoveredEdges;
      this._loaded = true;
      this._loadError = null;
      const summary = {
        recoveredEdgeCount: recoveredEdges.length,
        corruptPath,
        edges: this.getAllEdges(),
        message: corruptPath
          ? `已从备份恢复 ${recoveredEdges.length} 条关联；原损坏文件已保留至 ${corruptPath}`
          : `已从备份恢复 ${recoveredEdges.length} 条关联`,
      };
      this._emitChange({ type: "recovered", summary });
      return summary;
    }

    getAllEdges() {
      this._ensureLoaded();
      return this._edges.map((edge) => cloneEdge(edge));
    }

    getEdge(edgeID) {
      this._ensureLoaded();
      if (typeof edgeID !== "string" || !edgeID.trim()) {
        return null;
      }
      const found = this._edges.find((edge) => edge.id === edgeID.trim());
      return found ? cloneEdge(found) : null;
    }

    count(endpoint) {
      this._ensureLoaded();
      const targetKey = endpointIdentityKey(endpoint);
      let total = 0;
      for (const edge of this._edges) {
        if (endpointIdentityKey(edge.a) === targetKey || endpointIdentityKey(edge.b) === targetKey) {
          total += 1;
        }
      }
      return total;
    }

    list(endpoint) {
      this._ensureLoaded();
      const targetKey = endpointIdentityKey(endpoint);
      const results = [];
      for (const edge of this._edges) {
        const keyA = endpointIdentityKey(edge.a);
        const keyB = endpointIdentityKey(edge.b);
        if (keyA === targetKey) {
          results.push({
            id: edge.id,
            edgeID: edge.id,
            label: edge.label,
            self: cloneEndpoint(edge.a),
            peer: cloneEndpoint(edge.b),
            a: cloneEndpoint(edge.a),
            b: cloneEndpoint(edge.b),
            createdAt: edge.createdAt,
            updatedAt: edge.updatedAt,
          });
        } else if (keyB === targetKey) {
          results.push({
            id: edge.id,
            edgeID: edge.id,
            label: edge.label,
            self: cloneEndpoint(edge.b),
            peer: cloneEndpoint(edge.a),
            a: cloneEndpoint(edge.a),
            b: cloneEndpoint(edge.b),
            createdAt: edge.createdAt,
            updatedAt: edge.updatedAt,
          });
        }
      }
      return results;
    }

    add(endpointA, endpointB, label = "") {
      return this._enqueueMutation(async () => {
        this._ensureLoaded();
        const [canonicalA, canonicalB] = canonicalizeEndpoints(endpointA, endpointB);
        const normLabel = normalizeLabel(label);
        const pairKey = canonicalEdgePairKey(canonicalA, canonicalB);

        const existing = this._edges.find(
          (edge) => canonicalEdgePairKey(edge.a, edge.b) === pairKey
        );
        if (existing) {
          throw new RelationError(
            "DUPLICATE_RELATION",
            "这两个位置之间已存在双向关联，无需重复建立",
            { existingEdge: cloneEdge(existing) }
          );
        }

        const now = this._now();
        const iso = now.toISOString();
        let id = String(this._idGenerator()).trim();
        while (!id || this._edges.some((edge) => edge.id === id)) {
          id = `${id || "edge"}-${Math.random().toString(16).slice(2, 8)}`;
        }

        const newEdge = {
          id,
          a: canonicalA,
          b: canonicalB,
          label: normLabel,
          createdAt: iso,
          updatedAt: iso,
        };

        const nextEdges = [...this._edges, newEdge];
        const serialized = serializeDocument(nextEdges, now);
        await this._storage.writeAtomic(serialized);
        this._edges = nextEdges;
        const cloned = cloneEdge(newEdge);
        this._emitChange({ type: "added", edge: cloned });
        return cloned;
      });
    }

    updateLabel(edgeID, label) {
      return this._enqueueMutation(async () => {
        this._ensureLoaded();
        if (typeof edgeID !== "string" || !edgeID.trim()) {
          throw new RelationError("EDGE_NOT_FOUND", "未指定有效的关联 ID");
        }
        const targetId = edgeID.trim();
        const index = this._edges.findIndex((edge) => edge.id === targetId);
        if (index === -1) {
          throw new RelationError("EDGE_NOT_FOUND", `未找到关联记录：${targetId}`);
        }
        const normLabel = normalizeLabel(label);
        const now = this._now();
        const updatedEdge = {
          ...cloneEdge(this._edges[index]),
          label: normLabel,
          updatedAt: now.toISOString(),
        };
        const nextEdges = this._edges.slice();
        nextEdges[index] = updatedEdge;
        const serialized = serializeDocument(nextEdges, now);
        await this._storage.writeAtomic(serialized);
        this._edges = nextEdges;
        const cloned = cloneEdge(updatedEdge);
        this._emitChange({ type: "updated", edge: cloned });
        return cloned;
      });
    }

    remove(edgeID) {
      return this._enqueueMutation(async () => {
        this._ensureLoaded();
        if (typeof edgeID !== "string" || !edgeID.trim()) {
          throw new RelationError("EDGE_NOT_FOUND", "未指定有效的关联 ID");
        }
        const targetId = edgeID.trim();
        const index = this._edges.findIndex((edge) => edge.id === targetId);
        if (index === -1) {
          throw new RelationError("EDGE_NOT_FOUND", `未找到关联记录：${targetId}`);
        }
        const removedEdge = cloneEdge(this._edges[index]);
        const nextEdges = this._edges.filter((_, idx) => idx !== index);
        const now = this._now();
        const serialized = serializeDocument(nextEdges, now);
        await this._storage.writeAtomic(serialized);
        this._edges = nextEdges;
        this._emitChange({ type: "removed", edge: removedEdge });
        return removedEdge;
      });
    }
  }

  const exported = {
    SCHEMA_VERSION,
    PLUGIN_DATA_ID,
    MAX_LABEL_LENGTH,
    RelationError,
    RelationStore,
    JsonFileStorage,
    normalizeEndpoint,
     normalizeLabel,
    endpointIdentityKey,
    sameEndpointIdentity,
    canonicalEdgePairKey,
    parseAndValidateDocument,
    serializeDocument,
  };

  root.ZoteroPositionLinks = Object.assign(root.ZoteroPositionLinks || {}, exported);
  if (typeof module === "object" && module && module.exports) {
    module.exports = exported;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
