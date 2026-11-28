"use strict";

(function initHistoryModule(root) {
  const relations =
    (root && root.ZoteroPositionLinks) ||
    (typeof require === "function" ? require("./relations.js") : null);

  if (!relations || typeof relations.normalizeEndpoint !== "function") {
    throw new Error("relations.js must be loaded before history.js");
  }

  const { normalizeEndpoint } = relations;

  class NavigationError extends Error {
    constructor(code, message, details = undefined) {
      super(message);
      this.name = "NavigationError";
      this.code = code;
      if (details && typeof details === "object") {
        Object.assign(this, details);
      }
    }
  }

  /**
   * Session-only navigation history for plugin-initiated jumps.
   *
   * Concurrency policy: overlapping jump/back/forward calls while an async
   * navigation is already in flight are explicitly rejected with
   * NavigationError("NAVIGATION_IN_PROGRESS") so rapid clicks never advance
   * history out of order or land on unintended targets.
   */
  class NavigationHistory {
    constructor({ adapter } = {}) {
      if (!adapter || typeof adapter.navigate !== "function") {
        throw new NavigationError("INVALID_ADAPTER", "NavigationHistory 需要具备 navigate 方法的适配器");
      }
      this._adapter = adapter;
      this._steps = [];
      this._cursor = 0;
      this._inFlight = false;
      this._listeners = new Set();
    }

    get canBack() {
      return this._cursor > 0;
    }

    get canForward() {
      return this._cursor < this._steps.length;
    }

    get isBusy() {
      return this._inFlight;
    }

    get size() {
      return this._steps.length;
    }

    get cursor() {
      return this._cursor;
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

    _emit() {
      const snapshot = {
        canBack: this.canBack,
        canForward: this.canForward,
        isBusy: this.isBusy,
        cursor: this._cursor,
        size: this._steps.length,
      };
      for (const listener of Array.from(this._listeners)) {
        try {
          listener(snapshot);
        } catch {
          // Ignore UI observer errors
        }
      }
    }

    async _runExclusive(fn) {
      if (this._inFlight) {
        throw new NavigationError("NAVIGATION_IN_PROGRESS", "正在执行位置跳转，请稍候再试");
      }
      this._inFlight = true;
      this._emit();
      try {
        return await fn();
      } finally {
        this._inFlight = false;
        this._emit();
      }
    }

    jump(fromEndpoint, toEndpoint, options = {}) {
      return this._runExclusive(async () => {
        const from = normalizeEndpoint(fromEndpoint);
        const to = normalizeEndpoint(toEndpoint);
        const navOptions = {
          allowPageFallback: Boolean(options.allowPageFallback),
        };
        const result = await this._adapter.navigate(to, navOptions);
        if (!result || result.ok === false) {
          throw new NavigationError(
            result?.code || "NAVIGATION_FAILED",
            result?.reason || "目标位置导航未确认成功"
          );
        }

        const truncated = this._steps.slice(0, this._cursor);
        truncated.push({
          from,
          to,
          toOptions: navOptions,
        });
        this._steps = truncated;
        this._cursor = this._steps.length;
        return result;
      });
    }

    back() {
      return this._runExclusive(async () => {
        if (this._cursor <= 0) {
          throw new NavigationError("NO_BACK_HISTORY", "没有可返回的上一个位置");
        }
        const targetStep = this._steps[this._cursor - 1];
        const result = await this._adapter.navigate(targetStep.from, {
          allowPageFallback: false,
        });
        if (!result || result.ok === false) {
          throw new NavigationError(
            result?.code || "NAVIGATION_FAILED",
            result?.reason || "返回上一处失败"
          );
        }
        this._cursor -= 1;
        return result;
      });
    }

    forward() {
      return this._runExclusive(async () => {
        if (this._cursor >= this._steps.length) {
          throw new NavigationError("NO_FORWARD_HISTORY", "没有可前进的下一个位置");
        }
        const targetStep = this._steps[this._cursor];
        const result = await this._adapter.navigate(
          targetStep.to,
          targetStep.toOptions || { allowPageFallback: false }
        );
        if (!result || result.ok === false) {
          throw new NavigationError(
            result?.code || "NAVIGATION_FAILED",
            result?.reason || "前进跳转失败"
          );
        }
        this._cursor += 1;
        return result;
      });
    }

    clear() {
      this._steps = [];
      this._cursor = 0;
      this._emit();
    }
  }

  const exported = {
    NavigationError,
    NavigationHistory,
  };

  root.ZoteroPositionLinks = Object.assign(root.ZoteroPositionLinks || {}, exported);
  if (typeof module === "object" && module && module.exports) {
    module.exports = exported;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
