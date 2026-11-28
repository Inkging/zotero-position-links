"use strict";

var activePluginInstance = null;

function getBootstrapHost(overrides = {}) {
  return {
    Zotero: overrides.Zotero || (typeof Zotero !== "undefined" ? Zotero : null),
    Services: overrides.Services || (typeof Services !== "undefined" ? Services : null),
    IOUtils: overrides.IOUtils || (typeof IOUtils !== "undefined" ? IOUtils : null),
    PathUtils: overrides.PathUtils || (typeof PathUtils !== "undefined" ? PathUtils : null),
  };
}

function loadPluginModules(rootURI, host) {
  if (typeof rootURI === "string" && host.Services?.scriptloader?.loadSubScriptWithOptions) {
    const scope = globalThis;
    scope.ZoteroPositionLinks = {};
    const scripts = [
      "src/relations.js",
      "src/history.js",
      "src/zotero-adapter.js",
      "src/reader-ui.js",
    ];
    for (const relPath of scripts) {
      host.Services.scriptloader.loadSubScriptWithOptions(rootURI + relPath, {
        target: scope,
        ignoreCache: true,
      });
    }
    return scope.ZoteroPositionLinks;
  }

  if (typeof require === "function") {
    return Object.assign(
      {},
      require("./src/relations.js"),
      require("./src/history.js"),
      require("./src/zotero-adapter.js"),
      require("./src/reader-ui.js")
    );
  }

  throw new Error("无法加载插件脚本模块：缺少 Services.scriptloader");
}

function install(_data, _reason) {
  // No destructive or profile-mutating work during install
}

async function startup({ id, version, rootURI, hostOverrides } = {}, _reason) {
  if (activePluginInstance) {
    return activePluginInstance;
  }

  const host = getBootstrapHost(hostOverrides);
  const Z = host.Zotero;
  if (!Z) {
    throw new Error("Zotero 全局对象不可用，无法启动双向位置关联插件");
  }

  if (Z.initializationPromise && typeof Z.initializationPromise.then === "function") {
    await Z.initializationPromise;
  }

  const modules = loadPluginModules(rootURI, host);
  const {
    RelationStore,
    NavigationHistory,
    ZoteroAdapter,
    ReaderUIController,
    createProfileRelationStorage,
  } = modules;

  const adapter = new ZoteroAdapter({
    Zotero: Z,
    IOUtils: host.IOUtils,
  });
  const compatibility = adapter.getCompatibilityInfo();
  if (!compatibility.supported) {
    const msg = `[PositionLinks] 当前 Zotero (${compatibility.zoteroVersion}) 缺少必要接口: ${compatibility.missingAPIs.join(", ")}`;
    Z.logError?.(new Error(msg));
    throw new Error(msg);
  }

  const storage =
    hostOverrides?.storage ||
    createProfileRelationStorage({
      Zotero: Z,
      IOUtils: host.IOUtils,
      PathUtils: host.PathUtils,
    });
  const store = new RelationStore({ storage });

  try {
    await store.load();
  } catch (err) {
    // Keep lastLoadError visible in UI so corrupt data is never silently overwritten
    Z.logError?.(err);
  }

  const history = new NavigationHistory({ adapter });
  const ui = new ReaderUIController({
    pluginID: id || "position-links@local.zotero",
    Zotero: Z,
    store,
    adapter,
    history,
  });
  ui.startup();

  activePluginInstance = {
    pluginID: id || "position-links@local.zotero",
    version: version || "0.1.0",
    compatibility,
    storage,
    store,
    adapter,
    history,
    ui,
    classes: {
      RelationStore,
      NavigationHistory,
      ZoteroAdapter,
      ReaderUIController,
    },
  };

  Z.PositionLinks = activePluginInstance;
  Z.debug?.(`[PositionLinks] 已启动 v${activePluginInstance.version}`);
  return activePluginInstance;
}

function onMainWindowLoad(_params, _reason) {
  if (activePluginInstance?.ui) {
    activePluginInstance.ui.refreshAllSurfaces();
  }
}

function onMainWindowUnload(_params, _reason) {
  if (activePluginInstance?.ui) {
    activePluginInstance.ui.refreshAllSurfaces();
  }
}

function shutdown({ hostOverrides } = {}, _reason) {
  if (!activePluginInstance) {
    return;
  }
  const host = getBootstrapHost(hostOverrides);
  try {
    activePluginInstance.ui.shutdown();
    activePluginInstance.history.clear();
  } finally {
    if (host.Zotero && host.Zotero.PositionLinks === activePluginInstance) {
      delete host.Zotero.PositionLinks;
    }
    delete globalThis.ZoteroPositionLinks;
    activePluginInstance = null;
  }
}

function uninstall(_data, _reason) {
  // Intentionally preserve relations.json in profile directory
}

if (typeof module === "object" && module && module.exports) {
  module.exports = {
    install,
    startup,
    shutdown,
    uninstall,
    onMainWindowLoad,
    onMainWindowUnload,
  };
}
