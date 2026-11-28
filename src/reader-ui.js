"use strict";

(function initReaderUIModule(root) {
  const shared =
    (root && root.ZoteroPositionLinks) ||
    Object.assign(
      {},
      typeof require === "function" ? require("./relations.js") : {},
      typeof require === "function" ? require("./history.js") : {},
      typeof require === "function" ? require("./zotero-adapter.js") : {}
    );

  const {
    endpointIdentityKey,
    sameEndpointIdentity,
    normalizeEndpoint,
    formatPageDisplay,
  } = shared;

  const STYLE_ELEMENT_ID = "zpl-reader-styles";
  const READER_CSS = `
.zpl-toolbar-group [hidden],
.zpl-sidebar-badge[hidden],
.zpl-modal-backdrop [hidden] {
  display: none !important;
}
.zpl-toolbar-group {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-inline-end: 6px;
  font-size: 12px;
}
.zpl-toolbar-group .zpl-toolbar-btn {
  flex: 0 0 auto;
  width: auto;
  min-width: max-content;
  white-space: nowrap;
}
.zpl-toolbar-btn {
  padding: 2px 7px;
  border-radius: 4px;
  border: 1px solid rgba(127, 127, 127, 0.35);
  background: transparent;
  color: inherit;
  cursor: pointer;
  font-size: 12px;
  line-height: 1.4;
}
.zpl-toolbar-btn:disabled {
  opacity: 0.42;
  cursor: default;
}
.zpl-toolbar-origin {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  max-width: 240px;
  padding: 1px 6px;
  border-radius: 4px;
  background: rgba(46, 168, 229, 0.14);
  color: inherit;
  font-size: 11px;
}
.zpl-toolbar-origin-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.zpl-toolbar-error-btn {
  border-color: #d93025;
  color: #d93025;
  font-weight: 600;
}
.zpl-sidebar-badge {
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  margin-inline-end: 4px;
  border-radius: 10px;
  border: 1px solid rgba(46, 168, 229, 0.55);
  background: rgba(46, 168, 229, 0.12);
  color: inherit;
  font-size: 11px;
  line-height: 1.3;
  cursor: pointer;
}
.zpl-sidebar-badge.zpl-is-origin {
  border-color: #f19837;
  background: rgba(241, 152, 55, 0.18);
}
.zpl-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 99999;
  background: rgba(0, 0, 0, 0.38);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  box-sizing: border-box;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif;
}
.zpl-modal-panel {
  width: min(680px, 94vw);
  max-height: 84vh;
  display: flex;
  flex-direction: column;
  background: var(--material-background, #ffffff);
  color: var(--fill-primary, #1f2328);
  border: 1px solid rgba(127, 127, 127, 0.35);
  border-radius: 8px;
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.28);
  padding: 14px 16px;
  box-sizing: border-box;
  gap: 10px;
}
@media (prefers-color-scheme: dark) {
  .zpl-modal-panel {
    background: #2b2b2b;
    color: #f0f0f0;
  }
}
.zpl-modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.zpl-modal-title {
  font-size: 15px;
  font-weight: 600;
  margin: 0;
}
.zpl-modal-subtitle {
  font-size: 12px;
  opacity: 0.8;
  word-break: break-word;
}
.zpl-banner-error {
  padding: 6px 10px;
  border-radius: 5px;
  border: 1px solid #d93025;
  background: rgba(217, 48, 37, 0.12);
  color: #c5221f;
  font-size: 12px;
}
@media (prefers-color-scheme: dark) {
  .zpl-banner-error {
    color: #ff8a80;
  }
}
.zpl-banner-status {
  padding: 6px 10px;
  border-radius: 5px;
  border: 1px solid rgba(46, 168, 229, 0.5);
  background: rgba(46, 168, 229, 0.12);
  font-size: 12px;
}
.zpl-input {
  width: 100%;
  box-sizing: border-box;
  padding: 6px 8px;
  border-radius: 5px;
  border: 1px solid rgba(127, 127, 127, 0.45);
  background: transparent;
  color: inherit;
  font-size: 13px;
}
.zpl-list {
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-right: 2px;
}
.zpl-target-row {
  border: 1px solid rgba(127, 127, 127, 0.3);
  border-radius: 6px;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.zpl-target-row.zpl-row-broken {
  border-color: #d93025;
  background: rgba(217, 48, 37, 0.06);
}
.zpl-row-top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.zpl-row-paper {
  font-weight: 600;
  font-size: 13px;
  word-break: break-word;
}
.zpl-row-meta {
  font-size: 12px;
  opacity: 0.85;
}
.zpl-row-excerpt {
  font-size: 12px;
  padding: 4px 8px;
  border-inline-start: 3px solid rgba(46, 168, 229, 0.65);
  background: rgba(127, 127, 127, 0.08);
  word-break: break-word;
}
.zpl-row-label {
  font-size: 12px;
  font-weight: 500;
  color: #1a73e8;
  word-break: break-word;
}
@media (prefers-color-scheme: dark) {
  .zpl-row-label {
    color: #78b7ff;
  }
}
.zpl-broken-badge {
  display: inline-block;
  font-size: 12px;
  font-weight: 600;
  color: #d93025;
}
@media (prefers-color-scheme: dark) {
  .zpl-broken-badge {
    color: #ff8a80;
  }
}
.zpl-row-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.zpl-btn {
  padding: 4px 10px;
  border-radius: 4px;
  border: 1px solid rgba(127, 127, 127, 0.45);
  background: transparent;
  color: inherit;
  font-size: 12px;
  cursor: pointer;
}
.zpl-btn-primary {
  border-color: #1a73e8;
  background: #1a73e8;
  color: #ffffff;
}
.zpl-btn-danger {
  border-color: #d93025;
  color: #d93025;
}
.zpl-inline-edit {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 4px;
}
.zpl-toast {
  position: fixed;
  bottom: 18px;
  right: 18px;
  z-index: 100000;
  max-width: 360px;
  padding: 8px 12px;
  border-radius: 6px;
  background: rgba(32, 33, 36, 0.92);
  color: #ffffff;
  font-size: 12px;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.25);
}
`;

  function toArray(maybeList) {
    if (!maybeList || typeof maybeList === "string" || typeof maybeList.length !== "number") {
      return [];
    }
    try {
      return Array.from(maybeList);
    } catch {
      return [];
    }
  }

  function isDeadObject(target) {
    if (!target) return true;
    try {
      if (
        typeof Components !== "undefined" &&
        Components.utils &&
        typeof Components.utils.isDeadWrapper === "function" &&
        Components.utils.isDeadWrapper(target)
      ) {
        return true;
      }
      const doc = target.ownerDocument || (target.documentElement ? target : null);
      if (doc && doc.defaultView && doc.defaultView.closed) {
        return true;
      }
      return false;
    } catch {
      return true;
    }
  }

  function truncateText(text, maxChars = 28) {
    const clean = String(text || "").replace(/\s+/g, " ").trim();
    if (clean.length <= maxChars) return clean;
    return `${clean.slice(0, maxChars)}…`;
  }

  function comparePeerRows(rowA, rowB) {
    const titleCmp = String(rowA.resolved.display.title || "").localeCompare(
      String(rowB.resolved.display.title || ""),
      "zh-CN",
      { numeric: true, sensitivity: "base" }
    );
    if (titleCmp !== 0) return titleCmp;

    const pageA = Number.isInteger(rowA.resolved.livePageIndex) ? rowA.resolved.livePageIndex : 0;
    const pageB = Number.isInteger(rowB.resolved.livePageIndex) ? rowB.resolved.livePageIndex : 0;
    if (pageA !== pageB) return pageA - pageB;

    const excerptCmp = String(rowA.resolved.display.excerpt || "").localeCompare(
      String(rowB.resolved.display.excerpt || ""),
      "zh-CN",
      { numeric: true, sensitivity: "base" }
    );
    if (excerptCmp !== 0) return excerptCmp;

    return String(rowA.entry.id).localeCompare(String(rowB.entry.id));
  }

  function matchesFilterQuery(row, query) {
    const q = String(query || "").trim().toLowerCase();
    if (!q) return true;
    const { display } = row.resolved;
    const haystack = [
      display.title,
      display.authorText,
      display.year,
      display.pageText,
      display.excerpt,
      row.entry.label,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  }

  class ReaderUIController {
    constructor({ pluginID, Zotero: zoteroGlobal, store, adapter, history } = {}) {
      if (!store || !adapter || !history) {
        throw new Error("ReaderUIController 需要 store、adapter 和 history 实例");
      }
      this._pluginID = pluginID || "position-links@local.zotero";
      this._Zotero = zoteroGlobal || (typeof Zotero !== "undefined" ? Zotero : null);
      this._store = store;
      this._adapter = adapter;
      this._history = history;

      this._started = false;
      this._generation = 0;
      this._origin = null;
      this._registeredHooks = [];
      this._storeUnsub = null;
      this._historyUnsub = null;

      this._toolbars = new Set();
      this._badges = new Set();
      this._styles = new Set();
      this._modalsByDoc = new Map();
      this._toasts = new Set();
    }

    startup() {
      if (this._started) {
        return;
      }
      this._started = true;
      this._generation++;

      this._storeUnsub = this._store.subscribe(() => {
        this.refreshAllSurfaces();
      });
      this._historyUnsub = this._history.subscribe(() => {
        this.refreshToolbarStates();
      });

      const register = (type, handler) => {
        this._Zotero.Reader.registerEventListener(type, handler, this._pluginID);
        this._registeredHooks.push({ type, handler });
      };

      register("createAnnotationContextMenu", (event) => this._onAnnotationContextMenu(event));
      register("createViewContextMenu", (event) => this._onViewContextMenu(event));
      register("createThumbnailContextMenu", (event) => this._onThumbnailContextMenu(event));
      register("renderSidebarAnnotationHeader", (event) => this._onRenderSidebarAnnotationHeader(event));
      register("renderToolbar", (event) => this._onRenderToolbar(event));
    }

    shutdown() {
      if (!this._started && this._registeredHooks.length === 0) {
        return;
      }
      this._started = false;
      this._generation++;

      for (const { type, handler } of this._registeredHooks.splice(0)) {
        try {
          this._Zotero?.Reader?.unregisterEventListener?.(type, handler);
        } catch {
          // Ignore teardown error on closed Zotero
        }
      }

      if (this._storeUnsub) {
        this._storeUnsub();
        this._storeUnsub = null;
      }
      if (this._historyUnsub) {
        this._historyUnsub();
        this._historyUnsub = null;
      }

      for (const modal of Array.from(this._modalsByDoc.values())) {
        modal.close();
      }
      this._modalsByDoc.clear();

      for (const toolbar of Array.from(this._toolbars)) {
        this._disposeSurface(toolbar);
      }
      this._toolbars.clear();

      for (const badge of Array.from(this._badges)) {
        this._disposeSurface(badge);
      }
      this._badges.clear();

      for (const toast of Array.from(this._toasts)) {
        try {
          clearTimeout(toast.timer);
          if (!isDeadObject(toast.el)) {
            toast.el.remove();
          }
        } catch {
          // Ignore
        }
      }
      this._toasts.clear();

      for (const styleEl of Array.from(this._styles)) {
        try {
          if (!isDeadObject(styleEl)) {
            styleEl.remove();
          }
        } catch {
          // Ignore
        }
      }
      this._styles.clear();

      this._origin = null;
    }

    getOrigin() {
      if (!this._origin) return null;
      return {
        endpoint: normalizeEndpoint(this._origin.endpoint),
        summaryText: this._origin.summaryText,
      };
    }

    setOrigin(reader, rawEndpoint) {
      const endpoint = normalizeEndpoint(rawEndpoint);
      const summaryText = this._buildSyncEndpointSummary(reader, endpoint);
      this._origin = { endpoint, summaryText };
      this.refreshAllSurfaces();

      // Refine summary asynchronously from full item metadata if still same origin
      this._adapter
        .resolveEndpoint(endpoint)
        .then((resolved) => {
          if (
            this._origin &&
            sameEndpointIdentity(this._origin.endpoint, endpoint) &&
            resolved?.display
          ) {
            const titleShort = truncateText(resolved.display.title, 22);
            const excerptShort = endpoint.annotationKey
              ? ` · ${truncateText(resolved.display.excerpt, 16)}`
              : "";
            this._origin.summaryText = `《${titleShort}》${resolved.display.pageText}${excerptShort}`;
            this.refreshToolbarStates();
          }
        })
        .catch(() => undefined);
    }

    clearOrigin() {
      this._origin = null;
      this.refreshAllSurfaces();
    }

    _disposeSurface(surface) {
      for (const fn of surface.cleanups || []) {
        try {
          fn();
        } catch {
          // Ignore
        }
      }
      try {
        if (surface.rootEl && !isDeadObject(surface.rootEl)) {
          surface.rootEl.remove();
        }
      } catch {
        // Ignore
      }
    }

    _ensureStyles(doc) {
      if (!this._started || !doc || isDeadObject(doc)) return;
      const existing = doc.getElementById ? doc.getElementById(STYLE_ELEMENT_ID) : null;
      if (existing) return;
      const styleEl = doc.createElement("style");
      styleEl.id = STYLE_ELEMENT_ID;
      styleEl.textContent = READER_CSS;
      const parent = doc.head || doc.documentElement || doc.body;
      if (parent) {
        parent.appendChild(styleEl);
        this._styles.add(styleEl);
      }
    }

    _getReaderDocument(reader, eventDoc = null) {
      if (eventDoc && !isDeadObject(eventDoc)) {
        return eventDoc;
      }
      const doc = reader?._iframeWindow?.document;
      if (doc && !isDeadObject(doc)) {
        return doc;
      }
      return null;
    }

    _showToast(reader, message, durationMs = 2600) {
      if (!this._started) return;
      const doc = this._getReaderDocument(reader);
      if (!doc || !doc.body) return;
      this._ensureStyles(doc);
      const toastEl = doc.createElement("div");
      toastEl.className = "zpl-toast";
      toastEl.dataset.zplRole = "toast";
      toastEl.textContent = message;
      doc.body.appendChild(toastEl);
      const record = {
        el: toastEl,
        timer: setTimeout(() => {
          this._toasts.delete(record);
          try {
            if (!isDeadObject(toastEl)) toastEl.remove();
          } catch {
            // Ignore
          }
        }, durationMs),
      };
      this._toasts.add(record);
    }

    _buildSyncEndpointSummary(reader, endpoint) {
      let title = endpoint.attachmentKey;
      try {
        const ctx = this._adapter.extractReaderAttachmentContext(reader);
        if (ctx && ctx.item) {
          const meta = this._adapter._extractItemMetadata(ctx.item, endpoint.attachmentKey);
          if (meta?.title) {
            title = meta.title;
          }
        }
      } catch {
        // Fallback to attachmentKey
      }
      const pageText = formatPageDisplay(endpoint.pageIndex, endpoint.pageLabel);
      return `《${truncateText(title, 22)}》${pageText}`;
    }

    _safeCount(endpoint) {
      if (!this._store.isLoaded) return 0;
      try {
        return this._store.count(endpoint);
      } catch {
        return 0;
      }
    }

    _updateToolbarElement(toolbar) {
      toolbar.backBtn.disabled = !this._history.canBack || this._history.isBusy;
      toolbar.forwardBtn.disabled = !this._history.canForward || this._history.isBusy;

      if (this._origin) {
        toolbar.originBar.hidden = false;
        toolbar.originTextEl.textContent = `起点：${this._origin.summaryText}`;
      } else {
        toolbar.originBar.hidden = true;
        toolbar.originTextEl.textContent = "";
      }

      if (this._store.lastLoadError) {
        toolbar.errorBtn.hidden = false;
      } else {
        toolbar.errorBtn.hidden = true;
      }
    }

    refreshToolbarStates() {
      for (const toolbar of Array.from(this._toolbars)) {
        if (isDeadObject(toolbar.rootEl) || !toolbar.rootEl.isConnected) {
          this._disposeSurface(toolbar);
          this._toolbars.delete(toolbar);
          continue;
        }
        this._updateToolbarElement(toolbar);
      }
    }

    refreshAllSurfaces() {
      this.refreshToolbarStates();

      for (const badge of Array.from(this._badges)) {
        if (isDeadObject(badge.rootEl) || !badge.rootEl.isConnected) {
          this._disposeSurface(badge);
          this._badges.delete(badge);
          continue;
        }
        this._updateBadgeElement(badge);
      }

      for (const [doc, modal] of Array.from(this._modalsByDoc.entries())) {
        if (isDeadObject(doc) || isDeadObject(modal.rootEl) || !modal.rootEl.isConnected) {
          this._modalsByDoc.delete(doc);
          continue;
        }
        if (typeof modal.refresh === "function") {
          modal.refresh();
        }
      }
    }

    _updateBadgeElement(badge) {
      const count = this._safeCount(badge.endpoint);
      const isOrigin =
        Boolean(this._origin) && sameEndpointIdentity(this._origin.endpoint, badge.endpoint);
      badge.rootEl.classList.toggle("zpl-is-origin", isOrigin);

      if (count > 0) {
        badge.rootEl.hidden = false;
        badge.rootEl.textContent = isOrigin
          ? `起点 · 关联位置（${count}）`
          : `关联位置（${count}）`;
      } else if (isOrigin) {
        badge.rootEl.hidden = false;
        badge.rootEl.textContent = "当前关联起点";
      } else {
        badge.rootEl.hidden = true;
        badge.rootEl.textContent = "关联位置（0）";
      }
    }

    _onRenderSidebarAnnotationHeader(event) {
      if (!this._started) return;
      const { reader, doc, params, append } = event || {};
      if (!reader || !doc || typeof append !== "function") return;
      const endpoint = this._adapter.extractAnnotationEndpoint(reader, params?.annotation);
      if (!endpoint) return;

      this._ensureStyles(doc);
      const epKey = endpointIdentityKey(endpoint);

      for (const existing of Array.from(this._badges)) {
        if (
          isDeadObject(existing.rootEl) ||
          !existing.rootEl.isConnected ||
          (existing.doc === doc && existing.endpointKey === epKey)
        ) {
          this._disposeSurface(existing);
          this._badges.delete(existing);
        }
      }

      const btn = doc.createElement("button");
      btn.type = "button";
      btn.classList.add("zpl-sidebar-badge");
      btn.dataset.zplRole = "sidebar-badge";
      btn.dataset.zplEndpointKey = epKey;

      const onClick = (evt) => {
        evt.stopPropagation?.();
        if (this._safeCount(endpoint) > 0) {
          this._openChooserFromEvent(reader, endpoint);
        } else if (this._origin && sameEndpointIdentity(this._origin.endpoint, endpoint)) {
          this._showToast(reader, `当前起点：${this._origin.summaryText}`);
        }
      };
      btn.addEventListener("click", onClick);

      const badgeRecord = {
        reader,
        doc,
        endpoint,
        endpointKey: epKey,
        rootEl: btn,
        cleanups: [() => btn.removeEventListener("click", onClick)],
      };
      this._updateBadgeElement(badgeRecord);
      append(btn);
      this._badges.add(badgeRecord);
    }

    _onRenderToolbar(event) {
      if (!this._started) return;
      const { reader, doc, append } = event || {};
      if (!reader || reader._type !== "pdf" || !doc || typeof append !== "function") return;

      this._ensureStyles(doc);

      for (const existing of Array.from(this._toolbars)) {
        if (isDeadObject(existing.rootEl) || !existing.rootEl.isConnected || existing.doc === doc) {
          this._disposeSurface(existing);
          this._toolbars.delete(existing);
        }
      }

      const group = doc.createElement("div");
      group.className = "zpl-toolbar-group";
      group.dataset.zplRole = "toolbar-group";

      const errorBtn = doc.createElement("button");
      errorBtn.type = "button";
      errorBtn.className = "zpl-toolbar-btn zpl-toolbar-error-btn";
      errorBtn.dataset.zplRole = "storage-error-btn";
      errorBtn.textContent = "关联数据异常";
      errorBtn.hidden = !this._store.lastLoadError;

      const originBar = doc.createElement("span");
      originBar.className = "zpl-toolbar-origin";
      originBar.dataset.zplRole = "origin-indicator";
      originBar.hidden = true;

      const originTextEl = doc.createElement("span");
      originTextEl.className = "zpl-toolbar-origin-text";
      const cancelOriginBtn = doc.createElement("button");
      cancelOriginBtn.type = "button";
      cancelOriginBtn.className = "zpl-toolbar-btn";
      cancelOriginBtn.dataset.zplRole = "origin-cancel-btn";
      cancelOriginBtn.textContent = "取消起点";
      originBar.append(originTextEl, cancelOriginBtn);

      const backBtn = doc.createElement("button");
      backBtn.type = "button";
      backBtn.className = "toolbar-button zpl-toolbar-btn zpl-btn-back";
      backBtn.dataset.zplRole = "history-back-btn";
      backBtn.textContent = "返回上一处";
      backBtn.setAttribute("title", "返回上一次通过位置关联跳转前的批注或页面");

      const forwardBtn = doc.createElement("button");
      forwardBtn.type = "button";
      forwardBtn.className = "toolbar-button zpl-toolbar-btn zpl-btn-forward";
      forwardBtn.dataset.zplRole = "history-forward-btn";
      forwardBtn.textContent = "前进";
      forwardBtn.setAttribute("title", "前进到下一处位置关联目标");

      const onCancelOrigin = () => {
        this.clearOrigin();
        this._showToast(reader, "已取消关联起点");
      };
      const generation = this._generation;
      const onBack = async () => {
        try {
          await this._history.back();
        } catch (err) {
          if (this._started && generation === this._generation) {
            this.openAlertModal(reader, "返回上一处失败", err?.message || String(err));
          }
        }
      };
      const onForward = async () => {
        try {
          await this._history.forward();
        } catch (err) {
          if (this._started && generation === this._generation) {
            this.openAlertModal(reader, "前进跳转失败", err?.message || String(err));
          }
        }
      };
      const onErrorClick = () => {
        this.openRecoveryModal(reader);
      };

      cancelOriginBtn.addEventListener("click", onCancelOrigin);
      backBtn.addEventListener("click", onBack);
      forwardBtn.addEventListener("click", onForward);
      errorBtn.addEventListener("click", onErrorClick);

      group.append(errorBtn, originBar, backBtn, forwardBtn);

      const toolbarRecord = {
        reader,
        doc,
        rootEl: group,
        errorBtn,
        originBar,
        originTextEl,
        backBtn,
        forwardBtn,
        cleanups: [
          () => cancelOriginBtn.removeEventListener("click", onCancelOrigin),
          () => backBtn.removeEventListener("click", onBack),
          () => forwardBtn.removeEventListener("click", onForward),
          () => errorBtn.removeEventListener("click", onErrorClick),
        ],
      };
      this._updateToolbarElement(toolbarRecord);
      append(group);
      this._toolbars.add(toolbarRecord);
    }

    _buildContextMenuItemsForEndpoint(reader, endpoint, { isPage = false } = {}) {
      const items = [];
      if (this._store.lastLoadError) {
        items.push({
          label: "位置关联数据读取异常（点击查看／恢复备份）",
          disabled: false,
          persistent: true,
          onCommand: () => {
            this.openRecoveryModal(reader);
          },
        });
        return items;
      }

      const pageDesc = formatPageDisplay(endpoint.pageIndex, endpoint.pageLabel);
      const isSameAsOrigin =
        Boolean(this._origin) && sameEndpointIdentity(this._origin.endpoint, endpoint);

      items.push({
        label: isPage
          ? isSameAsOrigin
            ? `当前页已设为关联起点（${pageDesc}）`
            : `将此页设为关联起点（${pageDesc}）`
          : isSameAsOrigin
            ? "当前批注已设为关联起点"
            : "设为关联起点",
        disabled: false,
        persistent: true,
        onCommand: () => {
          this.setOrigin(reader, endpoint);
          this._showToast(reader, `已设为关联起点：${this._origin.summaryText}`);
        },
      });

      if (this._origin) {
        if (isSameAsOrigin) {
          items.push({
            label: isPage
              ? "不能将此页与自身关联（当前即为起点）"
              : "不能与自身建立关联（当前即为起点）",
            disabled: true,
            persistent: true,
            onCommand: () => {},
          });
        } else {
          const connectPrefix = isPage ? "将此页与起点关联" : "与起点建立双向关联";
          items.push({
            label: `${connectPrefix}（起点：${this._origin.summaryText}）`,
            disabled: false,
            persistent: true,
            onCommand: () => {
              this.openLinkComposer(reader, endpoint);
            },
          });
        }

        items.push({
          label: `取消关联起点（${this._origin.summaryText}）`,
          disabled: false,
          persistent: true,
          onCommand: () => {
            this.clearOrigin();
            this._showToast(reader, "已取消关联起点");
          },
        });
      }

      const count = this._safeCount(endpoint);
      items.push({
        label: isPage ? `此页关联位置（${count}）` : `关联位置（${count}）`,
        disabled: count === 0,
        persistent: true,
        onCommand: () => {
          this._openChooserFromEvent(reader, endpoint);
        },
      });

      return items;
    }

    _onAnnotationContextMenu(event) {
      if (!this._started) return;
      const { reader, params, append } = event || {};
      if (!reader || typeof append !== "function") return;
      const ids = toArray(params?.ids);
      if (ids.length !== 1) return;
      const endpoint = this._adapter.extractAnnotationEndpoint(reader, ids[0]);
      if (!endpoint) return;
      const menuItems = this._buildContextMenuItemsForEndpoint(reader, endpoint, { isPage: false });
      if (menuItems.length > 0) {
        append(...menuItems);
      }
    }

    _onViewContextMenu(event) {
      if (!this._started) return;
      const { reader, params, append } = event || {};
      if (!reader || typeof append !== "function") return;
      const pageEndpoint = this._adapter.extractClickedPageEndpoint(reader, params);
      if (!pageEndpoint) return;
      const menuItems = this._buildContextMenuItemsForEndpoint(reader, pageEndpoint, {
        isPage: true,
      });
      if (menuItems.length > 0) {
        append(...menuItems);
      }
    }

    _onThumbnailContextMenu(event) {
      if (!this._started) return;
      const { reader, params, append } = event || {};
      if (!reader || typeof append !== "function") return;
      const pageEndpoint = this._adapter.extractThumbnailPageEndpoint(reader, params);
      if (!pageEndpoint) return;
      const menuItems = this._buildContextMenuItemsForEndpoint(reader, pageEndpoint, {
        isPage: true,
      });
      if (menuItems.length > 0) {
        append(...menuItems);
      }
    }

    _mountModal(reader, titleText) {
      if (!this._started) return null;
      const doc = this._getReaderDocument(reader);
      if (!doc || !doc.body) {
        return null;
      }
      this._ensureStyles(doc);

      const prev = this._modalsByDoc.get(doc);
      if (prev) {
        prev.close();
      }

      const backdrop = doc.createElement("div");
      backdrop.className = "zpl-modal-backdrop";
      backdrop.dataset.zplRole = "modal-backdrop";

      const panel = doc.createElement("div");
      panel.className = "zpl-modal-panel";

      const header = doc.createElement("div");
      header.className = "zpl-modal-header";

      const titleEl = doc.createElement("h3");
      titleEl.className = "zpl-modal-title";
      titleEl.textContent = titleText;

      const closeBtn = doc.createElement("button");
      closeBtn.type = "button";
      closeBtn.className = "zpl-btn";
      closeBtn.dataset.zplRole = "modal-close-btn";
      closeBtn.textContent = "关闭";

      header.append(titleEl, closeBtn);

      const errorBanner = doc.createElement("div");
      errorBanner.className = "zpl-banner-error";
      errorBanner.dataset.zplRole = "modal-error-banner";
      errorBanner.hidden = true;

      const statusBanner = doc.createElement("div");
      statusBanner.className = "zpl-banner-status";
      statusBanner.dataset.zplRole = "modal-status-banner";
      statusBanner.hidden = true;

      panel.append(header, errorBanner, statusBanner);
      backdrop.appendChild(panel);
      doc.body.appendChild(backdrop);

      const cleanups = [];
      let closed = false;
      const generation = this._generation;
      const isActive = () => !closed && this._started && generation === this._generation && !isDeadObject(doc);
      const close = () => {
        if (closed) return;
        closed = true;
        this._modalsByDoc.delete(doc);
        for (const fn of cleanups) {
          try {
            fn();
          } catch {
            // Ignore
          }
        }
        try {
          if (!isDeadObject(backdrop)) backdrop.remove();
        } catch {
          // Ignore
        }
      };

      const onKeyDown = (evt) => {
        if (evt && evt.key === "Escape") {
          evt.preventDefault?.();
          close();
        }
      };
      const onBackdropClick = (evt) => {
        if (evt && evt.target === backdrop) {
          close();
        }
      };

      closeBtn.addEventListener("click", close);
      backdrop.addEventListener("click", onBackdropClick);
      doc.addEventListener("keydown", onKeyDown);
      cleanups.push(
        () => closeBtn.removeEventListener("click", close),
        () => backdrop.removeEventListener("click", onBackdropClick),
        () => doc.removeEventListener("keydown", onKeyDown)
      );

      const modalHandle = {
        doc,
        rootEl: backdrop,
        panel,
        titleEl,
        closeBtn,
        errorBanner,
        statusBanner,
        cleanups,
        close,
        isActive,
        refresh: null,
        setError(msg) {
          if (!isActive()) return;
          if (msg) {
            errorBanner.hidden = false;
            errorBanner.textContent = String(msg);
          } else {
            errorBanner.hidden = true;
            errorBanner.textContent = "";
          }
        },
        setStatus(msg) {
          if (!isActive()) return;
          if (msg) {
            statusBanner.hidden = false;
            statusBanner.textContent = String(msg);
          } else {
            statusBanner.hidden = true;
            statusBanner.textContent = "";
          }
        },
      };

      this._modalsByDoc.set(doc, modalHandle);
      return modalHandle;
    }

    openAlertModal(reader, titleText, errorMessage) {
      const modal = this._mountModal(reader, titleText);
      if (!modal) return null;
      modal.setError(errorMessage);
      return modal;
    }

    openRecoveryModal(reader) {
      const modal = this._mountModal(reader, "位置关联数据文件异常");
      if (!modal) return null;
      const { doc, panel } = modal;
      const errMsg = this._store.lastLoadError?.message || "关联数据文件无法解析或格式无效";
      modal.setError(errMsg);

      const hint = doc.createElement("div");
      hint.className = "zpl-modal-subtitle";
      hint.textContent =
        "为保护原有数据，插件不会静默覆盖损坏文件。您可以从上一份有效备份（.bak）恢复，原损坏文件将完整保留为 .corrupt-* 供排查。";

      const actions = doc.createElement("div");
      actions.className = "zpl-row-actions";

      const recoverBtn = doc.createElement("button");
      recoverBtn.type = "button";
      recoverBtn.className = "zpl-btn zpl-btn-primary";
      recoverBtn.dataset.zplRole = "recover-backup-btn";
      recoverBtn.textContent = "从上一份有效备份恢复";

      const onRecover = async () => {
        recoverBtn.disabled = true;
        modal.setError("");
        try {
          const summary = await this._store.recoverFromBackup();
          if (!modal.isActive()) return;
          modal.setStatus(summary.message);
          this._showToast(reader, summary.message, 4000);
        } catch (err) {
          recoverBtn.disabled = false;
          modal.setError(err?.message || String(err));
        }
      };
      recoverBtn.addEventListener("click", onRecover);
      modal.cleanups.push(() => recoverBtn.removeEventListener("click", onRecover));

      actions.appendChild(recoverBtn);
      panel.append(hint, actions);
      return modal;
    }

    openLinkComposer(reader, rawTargetEndpoint) {
      const targetEndpoint = normalizeEndpoint(rawTargetEndpoint);
      if (!this._origin) {
        return this.openAlertModal(reader, "尚未设置关联起点", "请先在来源批注或页面上选择“设为关联起点”。");
      }
      const originSnapshot = this.getOrigin();
      if (sameEndpointIdentity(originSnapshot.endpoint, targetEndpoint)) {
        return this.openAlertModal(reader, "无法建立自连", "不能将同一批注或同一页面与自身建立关联。");
      }

      const modal = this._mountModal(reader, "建立双向位置关联");
      if (!modal) return null;
      const { doc, panel } = modal;
      modal.closeBtn.textContent = "取消";

      const originLine = doc.createElement("div");
      originLine.className = "zpl-modal-subtitle";
      originLine.textContent = `起点：${originSnapshot.summaryText}`;

      const targetLine = doc.createElement("div");
      targetLine.className = "zpl-modal-subtitle";
      targetLine.textContent = `目标：${this._buildSyncEndpointSummary(reader, targetEndpoint)}`;

      const labelInput = doc.createElement("input");
      labelInput.type = "text";
      labelInput.className = "zpl-input";
      labelInput.dataset.zplRole = "link-label-input";
      labelInput.placeholder = "共享关系说明（可选，例如：公式（25）的来源）";

      const actions = doc.createElement("div");
      actions.className = "zpl-row-actions";

      const confirmBtn = doc.createElement("button");
      confirmBtn.type = "button";
      confirmBtn.className = "zpl-btn zpl-btn-primary";
      confirmBtn.dataset.zplRole = "link-confirm-btn";
      confirmBtn.textContent = "建立双向关联";

      const submit = async () => {
        if (confirmBtn.disabled) return;
        confirmBtn.disabled = true;
        modal.setError("");
        try {
          await this._store.add(originSnapshot.endpoint, targetEndpoint, labelInput.value);
          if (!modal.isActive()) return;
          modal.close();
          this._showToast(reader, "双向关联已保存（起点仍保留，可继续连接其他目标）");
        } catch (err) {
          confirmBtn.disabled = false;
          modal.setError(err?.message || String(err));
        }
      };

      const onInputKeyDown = (evt) => {
        if (evt && evt.key === "Enter") {
          evt.preventDefault?.();
          submit();
        }
      };

      confirmBtn.addEventListener("click", submit);
      labelInput.addEventListener("keydown", onInputKeyDown);
      modal.cleanups.push(
        () => confirmBtn.removeEventListener("click", submit),
        () => labelInput.removeEventListener("keydown", onInputKeyDown)
      );

      actions.appendChild(confirmBtn);
      panel.append(originLine, targetLine, labelInput, actions);
      labelInput.focus?.();
      return modal;
    }

    _openChooserFromEvent(reader, endpoint) {
      const generation = this._generation;
      this.openChooser(reader, endpoint).catch((err) => {
        this._Zotero.logError?.(err);
        if (this._started && generation === this._generation) {
          this.openAlertModal(reader, "无法读取关联位置", err?.message || String(err));
        }
      });
    }

    async openChooser(reader, rawSourceEndpoint) {
      const sourceEndpoint = normalizeEndpoint(rawSourceEndpoint);
      if (this._store.lastLoadError) {
        return this.openRecoveryModal(reader);
      }

      const modal = this._mountModal(reader, "关联位置列表");
      if (!modal) return null;
      const { doc, panel } = modal;

      const sourceSubtitle = doc.createElement("div");
      sourceSubtitle.className = "zpl-modal-subtitle";
      sourceSubtitle.textContent = `当前位置：${this._buildSyncEndpointSummary(reader, sourceEndpoint)}`;

      const searchInput = doc.createElement("input");
      searchInput.type = "text";
      searchInput.className = "zpl-input";
      searchInput.dataset.zplRole = "chooser-search-input";
      searchInput.placeholder = "筛选论文标题、摘录或关系说明…";

      const listContainer = doc.createElement("div");
      listContainer.className = "zpl-list";
      listContainer.dataset.zplRole = "chooser-list";

      panel.append(sourceSubtitle, searchInput, listContainer);

      let resolvedRows = [];
      let editingEdgeID = null;
      let renderGeneration = 0;
      let rowCleanups = [];

      const clearRowCleanups = () => {
        for (const fn of rowCleanups.splice(0)) {
          try {
            fn();
          } catch {
            // Ignore
          }
        }
      };
      modal.cleanups.push(clearRowCleanups);

      const renderFilteredList = () => {
        if (!modal.isActive()) return;
        clearRowCleanups();
        listContainer.replaceChildren();
        modal.titleEl.textContent = `关联位置列表（共 ${resolvedRows.length} 处）`;

        const visible = resolvedRows.filter((row) => matchesFilterQuery(row, searchInput.value));
        if (visible.length === 0) {
          const emptyEl = doc.createElement("div");
          emptyEl.className = "zpl-modal-subtitle";
          emptyEl.dataset.zplRole = "chooser-empty";
          emptyEl.textContent =
            resolvedRows.length === 0
              ? "当前位置暂无任何关联。"
              : "没有匹配筛选条件的目标位置。";
          listContainer.appendChild(emptyEl);
          return;
        }

        for (const row of visible) {
          const { entry, resolved } = row;
          const rowEl = doc.createElement("div");
          rowEl.className = "zpl-target-row";
          if (!resolved.ok) {
            rowEl.classList.add("zpl-row-broken");
          }

          const topLine = doc.createElement("div");
          topLine.className = "zpl-row-top";

          const paperEl = doc.createElement("div");
          paperEl.className = "zpl-row-paper";
          paperEl.textContent = resolved.display.title;

          const metaParts = [];
          if (resolved.display.authorText) {
            metaParts.push(resolved.display.authorText);
          }
          if (resolved.display.year) {
            metaParts.push(resolved.display.year);
          }
          metaParts.push(resolved.display.pageText);

          const metaEl = doc.createElement("div");
          metaEl.className = "zpl-row-meta";
          metaEl.textContent = metaParts.join(" · ");

          topLine.append(paperEl, metaEl);
          rowEl.appendChild(topLine);

          const excerptEl = doc.createElement("div");
          excerptEl.className = "zpl-row-excerpt";
          excerptEl.textContent = resolved.display.excerpt;
          rowEl.appendChild(excerptEl);

          if (entry.label) {
            const labelEl = doc.createElement("div");
            labelEl.className = "zpl-row-label";
            labelEl.textContent = `说明：${entry.label}`;
            rowEl.appendChild(labelEl);
          }

          if (!resolved.ok) {
            const brokenEl = doc.createElement("div");
            brokenEl.className = "zpl-broken-badge";
            brokenEl.dataset.zplRole = "row-broken-reason";
            brokenEl.textContent = `失效目标：${resolved.reason}`;
            rowEl.appendChild(brokenEl);
          }

          const actionsEl = doc.createElement("div");
          actionsEl.className = "zpl-row-actions";

          if (resolved.ok) {
            const jumpBtn = doc.createElement("button");
            jumpBtn.type = "button";
            jumpBtn.className = "zpl-btn zpl-btn-primary";
            jumpBtn.dataset.zplRole = "row-jump-btn";
            jumpBtn.textContent = "跳转";
            const onJump = async () => {
              jumpBtn.disabled = true;
              modal.setError("");
              try {
                await this._history.jump(sourceEndpoint, entry.peer, { allowPageFallback: false });
                modal.close();
              } catch (err) {
                jumpBtn.disabled = false;
                modal.setError(err?.message || String(err));
              }
            };
            jumpBtn.addEventListener("click", onJump);
            rowCleanups.push(() => jumpBtn.removeEventListener("click", onJump));
            actionsEl.appendChild(jumpBtn);
          } else if (resolved.status === "missing_annotation" && resolved.canFallbackToPage) {
            const fallbackBtn = doc.createElement("button");
            fallbackBtn.type = "button";
            fallbackBtn.className = "zpl-btn";
            fallbackBtn.dataset.zplRole = "row-page-fallback-btn";
            fallbackBtn.textContent = "仅打开原页面";
            const onFallback = async () => {
              fallbackBtn.disabled = true;
              modal.setError("");
              try {
                await this._history.jump(sourceEndpoint, entry.peer, { allowPageFallback: true });
                modal.close();
              } catch (err) {
                fallbackBtn.disabled = false;
                modal.setError(err?.message || String(err));
              }
            };
            fallbackBtn.addEventListener("click", onFallback);
            rowCleanups.push(() => fallbackBtn.removeEventListener("click", onFallback));
            actionsEl.appendChild(fallbackBtn);
          }

          const editBtn = doc.createElement("button");
          editBtn.type = "button";
          editBtn.className = "zpl-btn";
          editBtn.dataset.zplRole = "row-edit-btn";
          editBtn.textContent = "编辑说明";
          const onToggleEdit = () => {
            editingEdgeID = editingEdgeID === entry.id ? null : entry.id;
            renderFilteredList();
          };
          editBtn.addEventListener("click", onToggleEdit);
          rowCleanups.push(() => editBtn.removeEventListener("click", onToggleEdit));
          actionsEl.appendChild(editBtn);

          const unlinkBtn = doc.createElement("button");
          unlinkBtn.type = "button";
          unlinkBtn.className = "zpl-btn zpl-btn-danger";
          unlinkBtn.dataset.zplRole = "row-unlink-btn";
          unlinkBtn.textContent = "解除关联";
          const onUnlink = async () => {
            unlinkBtn.disabled = true;
            modal.setError("");
            try {
              await this._store.remove(entry.id);
              modal.setStatus("已解除双向关联（原始批注保留不变）");
            } catch (err) {
              unlinkBtn.disabled = false;
              modal.setError(err?.message || String(err));
            }
          };
          unlinkBtn.addEventListener("click", onUnlink);
          rowCleanups.push(() => unlinkBtn.removeEventListener("click", onUnlink));
          actionsEl.appendChild(unlinkBtn);

          rowEl.appendChild(actionsEl);

          if (editingEdgeID === entry.id) {
            const editRow = doc.createElement("div");
            editRow.className = "zpl-inline-edit";

            const editInput = doc.createElement("input");
            editInput.type = "text";
            editInput.className = "zpl-input";
            editInput.dataset.zplRole = "row-label-input";
            editInput.value = entry.label || "";
            editInput.placeholder = "输入共享关系说明（留空表示无说明）";

            const saveBtn = doc.createElement("button");
            saveBtn.type = "button";
            saveBtn.className = "zpl-btn zpl-btn-primary";
            saveBtn.dataset.zplRole = "row-save-label-btn";
            saveBtn.textContent = "保存说明";

            const cancelEditBtn = doc.createElement("button");
            cancelEditBtn.type = "button";
            cancelEditBtn.className = "zpl-btn";
            cancelEditBtn.textContent = "取消";

            const onSaveLabel = async () => {
              saveBtn.disabled = true;
              modal.setError("");
              try {
                await this._store.updateLabel(entry.id, editInput.value);
                editingEdgeID = null;
                modal.setStatus("关系说明已更新（两端同步生效）");
                await reloadRows();
              } catch (err) {
                saveBtn.disabled = false;
                modal.setError(err?.message || String(err));
              }
            };
            const onCancelEdit = () => {
              editingEdgeID = null;
              renderFilteredList();
            };

            saveBtn.addEventListener("click", onSaveLabel);
            cancelEditBtn.addEventListener("click", onCancelEdit);
            rowCleanups.push(
              () => saveBtn.removeEventListener("click", onSaveLabel),
              () => cancelEditBtn.removeEventListener("click", onCancelEdit)
            );

            editRow.append(editInput, saveBtn, cancelEditBtn);
            rowEl.appendChild(editRow);
          }

          listContainer.appendChild(rowEl);
        }
      };

      const reloadRows = async () => {
        if (!modal.isActive()) return;
        const gen = ++renderGeneration;
        const entries = this._store.list(sourceEndpoint);
        const rows = await Promise.all(
          entries.map(async (entry) => ({
            entry,
            resolved: await this._adapter.resolveEndpoint(entry.peer),
          }))
        );
        if (gen !== renderGeneration || !modal.isActive()) return;
        rows.sort(comparePeerRows);
        resolvedRows = rows;
        renderFilteredList();
      };

      const onSearchInput = () => {
        renderFilteredList();
      };
      searchInput.addEventListener("input", onSearchInput);
      modal.cleanups.push(() => searchInput.removeEventListener("input", onSearchInput));

      modal.refresh = () => {
        reloadRows().catch((err) => modal.setError(err?.message || String(err)));
      };

      try {
        await reloadRows();
        if (modal.isActive()) searchInput.focus?.();
      } catch (err) {
        modal.setError(err?.message || String(err));
      }
      return modal;
    }
  }

  const exported = {
    ReaderUIController,
    comparePeerRows,
    matchesFilterQuery,
  };

  root.ZoteroPositionLinks = Object.assign(root.ZoteroPositionLinks || {}, exported);
  if (typeof module === "object" && module && module.exports) {
    module.exports = exported;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
