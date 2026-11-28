export const ytPlayables = {
  get isAvailable() {
    return typeof window !== 'undefined' && typeof window.ytgame !== 'undefined';
  },

  get inPlayablesEnv() {
    return this.isAvailable && Boolean(window.ytgame.IN_PLAYABLES_ENV);
  },

  signalFirstFrame() {
    try {
      if (this.isAvailable && window.ytgame.game?.firstFrameReady) {
        window.ytgame.game.firstFrameReady();
      }
    } catch {
      // Ignore outside Playables
    }
  },

  signalGameReady() {
    try {
      if (this.isAvailable && window.ytgame.game?.gameReady) {
        window.ytgame.game.gameReady();
      }
    } catch {
      // Ignore outside Playables
    }
  },

  isAudioEnabled() {
    try {
      if (this.inPlayablesEnv && window.ytgame.system?.isAudioEnabled) {
        return window.ytgame.system.isAudioEnabled() !== false;
      }
    } catch {
      // Ignore
    }
    return true;
  },

  onAudioChange(cb) {
    try {
      if (this.inPlayablesEnv && window.ytgame.system?.onAudioEnabledChange) {
        window.ytgame.system.onAudioEnabledChange((enabled) => cb(Boolean(enabled)));
      }
    } catch {
      // Ignore
    }
  },

  onPause(cb) {
    try {
      if (this.isAvailable && window.ytgame.system?.onPause) {
        window.ytgame.system.onPause(cb);
      }
    } catch {
      // Ignore
    }
  },

  onResume(cb) {
    try {
      if (this.isAvailable && window.ytgame.system?.onResume) {
        window.ytgame.system.onResume(cb);
      }
    } catch {
      // Ignore
    }
  },

  async loadCloudData() {
    try {
      if (this.inPlayablesEnv && window.ytgame.game?.loadData) {
        const raw = await window.ytgame.game.loadData();
        return raw || '';
      }
    } catch {
      // Ignore
    }
    return '';
  },

  saveCloudData(jsonString) {
    try {
      if (this.inPlayablesEnv && window.ytgame.game?.saveData) {
        window.ytgame.game.saveData(jsonString).catch(() => {});
      }
    } catch {
      // Ignore
    }
  },

  sendScore(value) {
    try {
      if (this.inPlayablesEnv && window.ytgame.engagement?.sendScore) {
        window.ytgame.engagement.sendScore({ value: Math.floor(value) }).catch(() => {});
      }
    } catch {
      // Ignore
    }
  },
};
