export const state = {
  user: null,
  navOpen: false,
  authReady: false,
  lastStats: null,
};

export function setUser(user) {
  state.user = user;
}

export function updateStats(stats) {
  state.lastStats = stats;
  document.querySelectorAll("[data-nav-count]").forEach((node) => {
    const key = node.dataset.navCount;
    const value = stats?.[key];
    if (typeof value === "number") {
      node.textContent = value > 99 ? "99+" : String(value);
      node.hidden = false;
    }
  });
}
