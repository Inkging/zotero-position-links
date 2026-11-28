"use strict";

(function initZoteroAdapterModule(root) {
  const shared =
    (root && root.ZoteroPositionLinks) ||
    Object.assign(
      {},
      typeof require === "function" ? require("./relations.js") : {},
      typeof require === "function" ? require("./history.js") : {}
    );

  const {
    JsonFileStorage,
    normalizeEndpoint,
    NavigationError,
  } = shared;

  const TARGET_ZOTERO_VERSION = "10.0.8";
  const STORAGE_DIR_NAME = "zotero-position-links";
  const STORAGE_FILE_NAME = "relations.json";

  function formatPageDisplay(pageIndex, pageLabel) {
    if (!Number.isInteger(pageIndex) || pageIndex < 0) {
      return "未知页码";
    }
    const physicalNumber = pageIndex + 1;
    const trimmedLabel = typeof pageLabel === "string" ? pageLabel.trim() : "";
    if (!trimmedLabel || trimmedLabel === String(physicalNumber)) {
      return `第 ${physicalNumber} 页`;
    }
    return `第 ${trimmedLabel} 页（PDF 第 ${physicalNumber} 页）`;
  }

  function formatCreatorSummary(creators) {
    if (!Array.isArray(creators) || creators.length === 0) {
      return "";
    }
    const names = creators
      .map((creator) => {
        if (!creator || typeof creator !== "object") return "";
        const last = typeof creator.lastName === "string" ? creator.lastName.trim() : "";
        const full = typeof creator.name === "string" ? creator.name.trim() : "";
        const first = typeof creator.firstName === "string" ? creator.firstName.trim() : "";
        return last || full || first;
      })
      .filter(Boolean);
    if (names.length === 0) {
      return "";
    }
    if (names.length === 1) {
      return names[0];
    }
    if (names.length === 2) {
      return `${names[0]}, ${names[1]}`;
    }
    return `${names[0]} 等`;
  }

  function extractYearFromDate(rawDate, parsedYear = "") {
    if (typeof parsedYear === "string" && /^\d{4}$/.test(parsedYear.trim())) {
      return parsedYear.trim();
    }
    if (typeof rawDate !== "string" || !rawDate.trim()) {
      return "";
    }
    const match = rawDate.match(/\b(\d{4})\b/);
    return match ? match[1] : "";
  }

  function parseAnnotationPosition(rawPosition) {
    if (!rawPosition) {
      return null;
    }
    let parsed = rawPosition;
    if (typeof rawPosition === "string") {
      try {
        parsed = JSON.parse(rawPosition);
      } catch {
        return null;
      }
    }
    if (!parsed || typeof parsed !== "object") {
      return null;
    }
    if (!Number.isInteger(parsed.pageIndex) || parsed.pageIndex < 0) {
      return null;
    }
    return parsed;
  }

  function describeAnnotationExcerpt(annotationItem) {
    const text = typeof annotationItem.annotationText === "string"
      ? annotationItem.annotationText.replace(/\s+/g, " ").trim()
      : "";
    if (text) {
      return text;
    }
    const comment = typeof annotationItem.annotationComment === "string"
      ? annotationItem.annotationComment.replace(/\s+/g, " ").trim()
      : "";
    const type = annotationItem.annotationType || "annotation";
    if (type === "image") {
      return comment ? `区域批注：${comment}` : "区域批注";
    }
    if (type === "ink") {
      return comment ? `墨迹批注：${comment}` : "墨迹批注";
    }
    if (type === "note") {
      return comment || "便签批注";
    }
    if (type === "text") {
      return comment || "文本批注";
    }
    if (type === "underline") {
      return comment || "划线批注";
    }
    if (type === "highlight") {
      return comment || "高亮批注";
    }
    return comment || "批注位置";
  }

  function createZoteroIoDriver({ IOUtils: ioUtils, PathUtils: pathUtils } = {}) {
    const io = ioUtils || (typeof IOUtils !== "undefined" ? IOUtils : null);
    const pu = pathUtils || (typeof PathUtils !== "undefined" ? PathUtils : null);
    if (!io || !pu) {
      throw new Error("当前环境缺少 Zotero IOUtils / PathUtils 接口");
    }
    return {
      dirname(filePath) {
        return pu.parent(filePath);
      },
      async ensureDir(dirPath) {
        await io.makeDirectory(dirPath, { createAncestors: true, ignoreExisting: true });
      },
      async exists(targetPath) {
        return Boolean(await io.exists(targetPath));
      },
      async readText(targetPath) {
        return io.readUTF8(targetPath);
      },
      async writeText(targetPath, content) {
        await io.writeUTF8(targetPath, content);
      },
      async move(srcPath, destPath) {
        await io.move(srcPath, destPath);
      },
      async remove(targetPath) {
        await io.remove(targetPath, { ignoreAbsent: true });
      },
    };
  }

  function createProfileRelationStorage({
    Zotero: zoteroGlobal,
    IOUtils: ioUtils,
    PathUtils: pathUtils,
  } = {}) {
    const Z = zoteroGlobal || (typeof Zotero !== "undefined" ? Zotero : null);
    const pu = pathUtils || (typeof PathUtils !== "undefined" ? PathUtils : null);
    const profileDir = Z?.Profile?.dir || pu?.profileDir;
    if (!profileDir || !pu) {
      throw new Error("无法确定当前 Zotero 配置目录（Zotero.Profile.dir）");
    }
    const filePath = pu.join(profileDir, STORAGE_DIR_NAME, STORAGE_FILE_NAME);
    const io = createZoteroIoDriver({ IOUtils: ioUtils, PathUtils: pu });
    return new JsonFileStorage({ filePath, io });
  }

  class ZoteroAdapter {
    constructor({
      Zotero: zoteroGlobal,
      IOUtils: ioUtils,
      fileExists,
      delay,
      navigationTimeoutMs = 8000,
    } = {}) {
      this._Zotero = zoteroGlobal || (typeof Zotero !== "undefined" ? Zotero : null);
      if (!this._Zotero) {
        throw new Error("ZoteroAdapter 需要有效的 Zotero 宿主对象");
      }
      const io = ioUtils || (typeof IOUtils !== "undefined" ? IOUtils : null);
      this._fileExists =
        fileExists ||
        (io && typeof io.exists === "function"
          ? async (targetPath) => Boolean(await io.exists(targetPath))
          : async () => false);
      this._delay =
        delay ||
        ((ms) =>
          this._Zotero?.Promise?.delay
            ? this._Zotero.Promise.delay(ms)
            : new Promise((resolve) => setTimeout(resolve, ms)));
      this._navigationTimeoutMs = navigationTimeoutMs;
    }

    getCompatibilityInfo() {
      const missingAPIs = [];
      const Z = this._Zotero;
      if (!Z?.Items) missingAPIs.push("Zotero.Items");
      if (!Z?.Libraries) missingAPIs.push("Zotero.Libraries");
      if (!Z?.Reader) missingAPIs.push("Zotero.Reader");
      if (typeof Z?.Reader?.registerEventListener !== "function") {
        missingAPIs.push("Zotero.Reader.registerEventListener");
      }
      if (typeof Z?.Reader?.open !== "function") {
        missingAPIs.push("Zotero.Reader.open");
      }
      const version = String(Z?.version || "unknown");
      const warnings = [];
      if (version !== TARGET_ZOTERO_VERSION && !version.startsWith("10.0.")) {
        warnings.push(`当前 Zotero 版本为 ${version}，本插件主要针对 ${TARGET_ZOTERO_VERSION} 验证`);
      }
      return {
        zoteroVersion: version,
        targetVersion: TARGET_ZOTERO_VERSION,
        supported: missingAPIs.length === 0,
        missingAPIs,
        warnings,
      };
    }

    _findOpenReaderByItemID(itemID) {
      const readers = this._Zotero?.Reader?._readers;
      if (!Array.isArray(readers)) {
        return null;
      }
      return readers.find((r) => r && r.itemID === itemID && !r._isTabClosed) || null;
    }

    _getReaderPageLabels(reader) {
      if (!reader) return [];
      const viewLabels = reader._internalReader?._primaryView?._pageLabels;
      if (viewLabels && typeof viewLabels.length === "number" && typeof viewLabels !== "string") {
        return Array.from(viewLabels);
      }
      const stateLabels = reader._internalReader?._state?.pageLabels;
      if (stateLabels && typeof stateLabels.length === "number" && typeof stateLabels !== "string") {
        return Array.from(stateLabels);
      }
      return [];
    }

    _getReaderPageCount(reader, attachment) {
      const pdfDocPages =
        reader?._internalReader?._primaryView?._iframeWindow?.PDFViewerApplication?.pdfDocument?.numPages;
      if (Number.isInteger(pdfDocPages) && pdfDocPages > 0) {
        return pdfDocPages;
      }
      if (Number.isInteger(attachment?._numPages) && attachment._numPages > 0) {
        return attachment._numPages;
      }
      return null;
    }

    _extractItemMetadata(attachment, fallbackKey) {
      let parentItem = null;
      if (attachment?.parentItem && !attachment.parentItem.deleted) {
        parentItem = attachment.parentItem;
      } else if (attachment?.parentID && this._Zotero?.Items?.get) {
        const candidate = this._Zotero.Items.get(attachment.parentID);
        if (candidate && !candidate.deleted) {
          parentItem = candidate;
        }
      }

      const sourceItem = parentItem || attachment;
      const rawTitle =
        (typeof sourceItem?.getField === "function" && sourceItem.getField("title")) ||
        (typeof attachment?.getField === "function" && attachment.getField("title")) ||
        attachment?.attachmentFilename ||
        fallbackKey;
      const title = String(rawTitle || fallbackKey).trim() || fallbackKey;

      const creators =
        typeof parentItem?.getCreators === "function"
          ? parentItem.getCreators()
          : typeof attachment?.getCreators === "function"
            ? attachment.getCreators()
            : [];
      const authorText = formatCreatorSummary(creators);

      const yearField =
        typeof sourceItem?.getField === "function" ? String(sourceItem.getField("year") || "") : "";
      const dateField =
        typeof sourceItem?.getField === "function" ? String(sourceItem.getField("date") || "") : "";
      let parsedYear = yearField;
      if (!parsedYear && dateField && typeof this._Zotero?.Date?.strToDate === "function") {
        const parsed = this._Zotero.Date.strToDate(dateField);
        if (parsed && parsed.year) {
          parsedYear = String(parsed.year);
        }
      }
      const year = extractYearFromDate(dateField, parsedYear);

      return {
        title,
        authorText,
        year,
      };
    }

    async _lookupItem(libraryID, key) {
      if (typeof this._Zotero?.Items?.getByLibraryAndKeyAsync === "function") {
        return this._Zotero.Items.getByLibraryAndKeyAsync(libraryID, key);
      }
      if (typeof this._Zotero?.Items?.getByLibraryAndKey === "function") {
        return this._Zotero.Items.getByLibraryAndKey(libraryID, key);
      }
      return null;
    }

    async resolveEndpoint(rawEndpoint) {
      const ep = normalizeEndpoint(rawEndpoint);
      const fallbackDisplayBase = {
        title: `未知文献（附件 ${ep.attachmentKey}）`,
        authorText: "",
        year: "",
        pageText: formatPageDisplay(ep.pageIndex, ep.pageLabel),
        excerpt: ep.annotationKey ? `批注 ${ep.annotationKey}` : "页面位置",
      };

      const library = this._Zotero?.Libraries?.get?.(ep.libraryID);
      if (!library) {
        return {
          ok: false,
          status: "missing_library",
          canFallbackToPage: false,
          reason: `找不到文献库（libraryID=${ep.libraryID}）`,
          endpoint: ep,
          livePageIndex: ep.pageIndex,
          livePageLabel: ep.pageLabel,
          display: fallbackDisplayBase,
        };
      }

      if (typeof library.waitForDataLoad === "function") {
        await library.waitForDataLoad("item");
      }

      const attachment = await this._lookupItem(ep.libraryID, ep.attachmentKey);
      if (
        !attachment ||
        attachment.deleted ||
        (typeof attachment.isFileAttachment === "function" && !attachment.isFileAttachment()) ||
        (typeof attachment.isPDFAttachment === "function" && !attachment.isPDFAttachment())
      ) {
        return {
          ok: false,
          status: "missing_attachment",
          canFallbackToPage: false,
          reason: "目标 PDF 附件不存在或已被删除",
          endpoint: ep,
          livePageIndex: ep.pageIndex,
          livePageLabel: ep.pageLabel,
          display: fallbackDisplayBase,
        };
      }

      let parentDeleted = false;
      if (attachment.parentItem && attachment.parentItem.deleted) {
        parentDeleted = true;
      } else if (attachment.parentID && this._Zotero?.Items?.get) {
        const p = this._Zotero.Items.get(attachment.parentID);
        if (p && p.deleted) {
          parentDeleted = true;
        }
      }
      if (parentDeleted) {
        return {
          ok: false,
          status: "missing_attachment",
          canFallbackToPage: false,
          reason: "目标所属文献条目已被移入回收站",
          endpoint: ep,
          livePageIndex: ep.pageIndex,
          livePageLabel: ep.pageLabel,
          display: fallbackDisplayBase,
        };
      }

      const meta = this._extractItemMetadata(attachment, ep.attachmentKey);
      const filePath =
        typeof attachment.getFilePathAsync === "function"
          ? await attachment.getFilePathAsync()
          : null;
      const hasFile = Boolean(filePath) && (await this._fileExists(filePath));
      if (!hasFile) {
        return {
          ok: false,
          status: "missing_file",
          canFallbackToPage: false,
          reason: "目标 PDF 本地文件缺失，无法打开",
          endpoint: ep,
          attachmentID: attachment.id,
          livePageIndex: ep.pageIndex,
          livePageLabel: ep.pageLabel,
          display: {
            ...meta,
            pageText: formatPageDisplay(ep.pageIndex, ep.pageLabel),
            excerpt: ep.annotationKey ? "批注所在 PDF 文件缺失" : "页面位置（PDF 文件缺失）",
          },
        };
      }

      const openReader = this._findOpenReaderByItemID(attachment.id);
      const pageLabels = this._getReaderPageLabels(openReader);
      const knownPageCount = this._getReaderPageCount(openReader, attachment);

      if (ep.annotationKey) {
        let annItem = await this._lookupItem(ep.libraryID, ep.annotationKey);
        if (
          !annItem &&
          typeof attachment.getAnnotations === "function"
        ) {
          annItem = attachment.getAnnotations().find((a) => a && a.key === ep.annotationKey) || null;
        }
        const validAnnotation =
          annItem &&
          !annItem.deleted &&
          (typeof annItem.isAnnotation !== "function" || annItem.isAnnotation()) &&
          (annItem.parentID === undefined || annItem.parentID === attachment.id);

        if (!validAnnotation) {
          const fallbackLabel = pageLabels[ep.pageIndex] || ep.pageLabel;
          const canFallback =
            knownPageCount === null ? true : ep.pageIndex < knownPageCount;
          return {
            ok: false,
            status: "missing_annotation",
            canFallbackToPage: canFallback,
            fallbackPageIndex: ep.pageIndex,
            fallbackPageLabel: fallbackLabel,
            reason: "原批注已被删除",
            endpoint: ep,
            attachmentID: attachment.id,
            livePageIndex: ep.pageIndex,
            livePageLabel: fallbackLabel,
            display: {
              ...meta,
              pageText: formatPageDisplay(ep.pageIndex, fallbackLabel),
              excerpt: "原批注已删除",
            },
          };
        }

        const livePosition = parseAnnotationPosition(annItem.annotationPosition);
        const livePageIndex = livePosition ? livePosition.pageIndex : ep.pageIndex;
        const livePageLabel =
          (typeof annItem.annotationPageLabel === "string" && annItem.annotationPageLabel.trim()) ||
          pageLabels[livePageIndex] ||
          (livePageIndex === ep.pageIndex ? ep.pageLabel : undefined);

        return {
          ok: true,
          status: "ok",
          targetKind: "annotation",
          canFallbackToPage: false,
          endpoint: ep,
          attachmentID: attachment.id,
          annotationKey: ep.annotationKey,
          annotationType: annItem.annotationType || "annotation",
          livePosition,
          livePageIndex,
          livePageLabel,
          display: {
            ...meta,
            pageText: formatPageDisplay(livePageIndex, livePageLabel),
            excerpt: describeAnnotationExcerpt(annItem),
          },
        };
      }

      if (knownPageCount !== null && ep.pageIndex >= knownPageCount) {
        return {
          ok: false,
          status: "missing_page",
          canFallbackToPage: false,
          reason: `目标页超出 PDF 总页数（共 ${knownPageCount} 页）`,
          endpoint: ep,
          attachmentID: attachment.id,
          livePageIndex: ep.pageIndex,
          livePageLabel: ep.pageLabel,
          display: {
            ...meta,
            pageText: formatPageDisplay(ep.pageIndex, ep.pageLabel),
            excerpt: "页面超出范围",
          },
        };
      }

      const livePageLabel = pageLabels[ep.pageIndex] || ep.pageLabel;
      return {
        ok: true,
        status: "ok",
        targetKind: "page",
        canFallbackToPage: false,
        endpoint: ep,
        attachmentID: attachment.id,
        livePageIndex: ep.pageIndex,
        livePageLabel,
        display: {
          ...meta,
          pageText: formatPageDisplay(ep.pageIndex, livePageLabel),
          excerpt: "页面位置",
        },
      };
    }

    async _waitUntil(predicate, label) {
      const deadline = Date.now() + this._navigationTimeoutMs;
      while (Date.now() < deadline) {
        const value = predicate();
        if (value) return value;
        await this._delay(20);
      }
      throw new NavigationError("NAVIGATION_TIMEOUT", `等待${label}超时，未确认目标位置`);
    }

    async _waitForPromise(promise, label) {
      let timer;
      try {
        return await Promise.race([
          promise,
          new Promise((_, reject) => {
            timer = setTimeout(() => reject(new NavigationError(
              "NAVIGATION_TIMEOUT", `等待${label}超时，未确认目标位置`
            )), this._navigationTimeoutMs);
          }),
        ]);
      } finally {
        clearTimeout(timer);
      }
    }

    async _waitForReaderReady(attachmentID, initialReader) {
      const reader = await this._waitUntil(
        () => initialReader || this._findOpenReaderByItemID(attachmentID), "目标 PDF 阅读器"
      );

      if (typeof reader._waitForReader === "function") {
        await this._waitForPromise(reader._waitForReader(), "阅读器窗口");
      }
      if (reader._initPromise && typeof reader._initPromise.then === "function") {
        await this._waitForPromise(reader._initPromise, "阅读器初始化");
      }

      await this._waitUntil(() => reader._internalReader?._primaryView, "PDF 视图");
      return reader;
    }

    async navigate(rawEndpoint, { allowPageFallback = false } = {}) {
      const resolved = await this.resolveEndpoint(rawEndpoint);
      let navigateAsPageFallback = false;
      let targetLocation;
      let targetPageIndex = resolved.livePageIndex;

      if (!resolved.ok) {
        if (
          resolved.status === "missing_annotation" &&
          allowPageFallback === true &&
          resolved.canFallbackToPage
        ) {
          navigateAsPageFallback = true;
          targetPageIndex = resolved.fallbackPageIndex;
          targetLocation = { pageIndex: targetPageIndex };
        } else {
          throw new NavigationError(
            String(resolved.status || "navigation_failed").toUpperCase(),
            resolved.reason || "目标位置不可用",
            { resolved }
          );
        }
      } else if (resolved.targetKind === "annotation") {
        targetLocation = { annotationID: resolved.annotationKey };
      } else {
        targetLocation = { pageIndex: targetPageIndex };
      }

      // Open/select first. Supplying a location here queues an unobserved native
      // navigation before the last-used split view is ready.
      const opened = await this._waitForPromise(
        this._Zotero.Reader.open(resolved.attachmentID), "打开 PDF"
      );
      const reader = await this._waitForReaderReady(resolved.attachmentID, opened);
      const internal = reader._internalReader;
      const view = internal._lastView || internal._primaryView;
      if (view.initializedPromise) {
        await this._waitForPromise(view.initializedPromise, "目标 PDF 视图初始化");
      }

      const pageCount = this._getReaderPageCount(reader);
      if (pageCount !== null && targetPageIndex >= pageCount) {
        throw new NavigationError(
          "MISSING_PAGE",
          `目标页超出 PDF 总页数（共 ${pageCount} 页）`
        );
      }

      if (typeof reader.navigate !== "function" || typeof internal.setSelectedAnnotations !== "function") {
        throw new NavigationError("UNSUPPORTED_READER", "目标阅读器缺少定位或批注选择接口");
      }
      await this._waitForPromise(reader.navigate(targetLocation), "应用 PDF 跳转");
      const ids = targetLocation.annotationID ? [targetLocation.annotationID] : [];
      // Match Zotero's own navigate wrapper: privileged sandbox arrays cannot
      // be read directly by the reader iframe's content compartment.
      const readerIDs = typeof Components !== "undefined"
        ? Components.utils.cloneInto(ids, reader._iframeWindow)
        : ids;
      await this._waitForPromise(internal.setSelectedAnnotations(readerIDs), "选择目标批注");
      // The outer Zotero navigate() does not return the internal promise.
      // Confirm PDF.js's actual page and the reader's actual selection instead.
      await this._waitUntil(() => {
        const page = view._iframeWindow?.PDFViewerApplication?.pdfViewer?.currentPageNumber;
        const selected = internal._state?.selectedAnnotationIDs;
        return page === targetPageIndex + 1 && Array.isArray(selected) &&
          (targetLocation.annotationID ? selected.includes(targetLocation.annotationID) : selected.length === 0);
      }, "目标页码和批注选中状态");

      return {
        ok: true,
        usedPageFallback: navigateAsPageFallback,
        endpoint: resolved.endpoint,
        resolved,
        location: targetLocation,
      };
    }

    extractReaderAttachmentContext(reader) {
      if (!reader || reader._type !== "pdf") {
        return null;
      }
      const item =
        reader._item ||
        (reader.itemID && this._Zotero?.Items?.get ? this._Zotero.Items.get(reader.itemID) : null);
      if (!item || !item.key || !Number.isInteger(item.libraryID)) {
        return null;
      }
      return {
        libraryID: item.libraryID,
        attachmentKey: item.key,
        attachmentID: item.id,
        item,
      };
    }

    extractAnnotationEndpoint(reader, annotationKeyOrObject) {
      const ctx = this.extractReaderAttachmentContext(reader);
      if (!ctx) {
        return null;
      }
      const annotationKey =
        typeof annotationKeyOrObject === "string"
          ? annotationKeyOrObject.trim()
          : typeof annotationKeyOrObject?.id === "string"
            ? annotationKeyOrObject.id.trim()
            : typeof annotationKeyOrObject?.key === "string"
              ? annotationKeyOrObject.key.trim()
              : "";
      if (!annotationKey) {
        return null;
      }

      let pageIndex = null;
      let pageLabel;
      let anchorType = "annotation";

      if (typeof annotationKeyOrObject === "object" && annotationKeyOrObject) {
        const pos = parseAnnotationPosition(annotationKeyOrObject.position);
        if (pos) {
          pageIndex = pos.pageIndex;
        }
        if (typeof annotationKeyOrObject.pageLabel === "string" && annotationKeyOrObject.pageLabel.trim()) {
          pageLabel = annotationKeyOrObject.pageLabel.trim();
        }
        if (typeof annotationKeyOrObject.type === "string" && annotationKeyOrObject.type.trim()) {
          anchorType = annotationKeyOrObject.type.trim();
        }
      }

      const annItem =
        this._Zotero?.Items?.getByLibraryAndKey?.(ctx.libraryID, annotationKey) || null;
      if (annItem && !annItem.deleted) {
        const pos = parseAnnotationPosition(annItem.annotationPosition);
        if (pos) {
          pageIndex = pos.pageIndex;
        }
        if (!pageLabel && typeof annItem.annotationPageLabel === "string" && annItem.annotationPageLabel.trim()) {
          pageLabel = annItem.annotationPageLabel.trim();
        }
        if (typeof annItem.annotationType === "string" && annItem.annotationType.trim()) {
          anchorType = annItem.annotationType.trim();
        }
      }

      if (pageIndex === null) {
        const stateAnn = reader._internalReader?._state?.annotations?.find(
          (a) => a && a.id === annotationKey
        );
        const pos = parseAnnotationPosition(stateAnn?.position);
        if (pos) {
          pageIndex = pos.pageIndex;
        }
        if (!pageLabel && typeof stateAnn?.pageLabel === "string" && stateAnn.pageLabel.trim()) {
          pageLabel = stateAnn.pageLabel.trim();
        }
        if (typeof stateAnn?.type === "string" && stateAnn.type.trim()) {
          anchorType = stateAnn.type.trim();
        }
      }

      if (!Number.isInteger(pageIndex) || pageIndex < 0) {
        return null;
      }

      if (!pageLabel) {
        const labels = this._getReaderPageLabels(reader);
        if (typeof labels[pageIndex] === "string" && labels[pageIndex].trim()) {
          pageLabel = labels[pageIndex].trim();
        }
      }

      return normalizeEndpoint({
        libraryID: ctx.libraryID,
        attachmentKey: ctx.attachmentKey,
        annotationKey,
        pageIndex,
        pageLabel,
        anchorType,
      });
    }

    /**
     * Extract exact clicked PDF page from Zotero 10.0.8 createViewContextMenu params.
     * Never approximates with currentPageIndex when click coordinates fall outside a page.
     */
    extractClickedPageEndpoint(reader, params) {
      const ctx = this.extractReaderAttachmentContext(reader);
      if (!ctx || !params || typeof params !== "object") {
        return null;
      }

      let pageIndex = null;
      if (
        params.position &&
        Number.isInteger(params.position.pageIndex) &&
        params.position.pageIndex >= 0
      ) {
        pageIndex = params.position.pageIndex;
      } else if (Number.isFinite(params.x) && Number.isFinite(params.y)) {
        const view = reader._internalReader?._lastView || reader._internalReader?._primaryView;
        const iframeEl = view?._iframe;
        const iframeDoc = view?._iframeWindow?.document;
        if (
          iframeEl &&
          typeof iframeEl.getBoundingClientRect === "function" &&
          iframeDoc &&
          typeof iframeDoc.elementFromPoint === "function"
        ) {
          const rect = iframeEl.getBoundingClientRect();
          const originX = Number.isFinite(rect.x) ? rect.x : rect.left;
          const originY = Number.isFinite(rect.y) ? rect.y : rect.top;
          if (Number.isFinite(originX) && Number.isFinite(originY)) {
            const targetEl = iframeDoc.elementFromPoint(params.x - originX, params.y - originY);
            const pageEl =
              targetEl && typeof targetEl.closest === "function"
                ? targetEl.closest(".page[data-page-number]")
                : null;
            const attr = pageEl?.getAttribute?.("data-page-number");
            const pageNumber = attr ? Number.parseInt(attr, 10) : NaN;
            if (Number.isInteger(pageNumber) && pageNumber >= 1) {
              pageIndex = pageNumber - 1;
            }
          }
        }
      }

      if (!Number.isInteger(pageIndex) || pageIndex < 0) {
        return null;
      }

      const labels = this._getReaderPageLabels(reader);
      const pageLabel =
        typeof labels[pageIndex] === "string" && labels[pageIndex].trim()
          ? labels[pageIndex].trim()
          : undefined;

      return normalizeEndpoint({
        libraryID: ctx.libraryID,
        attachmentKey: ctx.attachmentKey,
        pageIndex,
        pageLabel,
        anchorType: "page",
      });
    }

    extractThumbnailPageEndpoint(reader, params) {
      const ctx = this.extractReaderAttachmentContext(reader);
      if (
        !ctx ||
        !params ||
        !params.pageIndexes ||
        typeof params.pageIndexes.length !== "number" ||
        typeof params.pageIndexes === "string"
      ) {
        return null;
      }
      const pageIndexes = Array.from(params.pageIndexes);
      if (pageIndexes.length !== 1) {
        return null;
      }
      const pageIndex = pageIndexes[0];
      if (!Number.isInteger(pageIndex) || pageIndex < 0) {
        return null;
      }
      const labels = this._getReaderPageLabels(reader);
      const pageLabel =
        typeof labels[pageIndex] === "string" && labels[pageIndex].trim()
          ? labels[pageIndex].trim()
          : undefined;
      return normalizeEndpoint({
        libraryID: ctx.libraryID,
        attachmentKey: ctx.attachmentKey,
        pageIndex,
        pageLabel,
        anchorType: "page",
      });
    }
  }

  const exported = {
    TARGET_ZOTERO_VERSION,
    STORAGE_DIR_NAME,
    STORAGE_FILE_NAME,
    ZoteroAdapter,
    createZoteroIoDriver,
    createProfileRelationStorage,
    formatPageDisplay,
    formatCreatorSummary,
    extractYearFromDate,
    parseAnnotationPosition,
    describeAnnotationExcerpt,
  };

  root.ZoteroPositionLinks = Object.assign(root.ZoteroPositionLinks || {}, exported);
  if (typeof module === "object" && module && module.exports) {
    module.exports = exported;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
