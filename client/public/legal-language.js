document.querySelector("[data-language]")?.addEventListener("click", event => {
  try {
    localStorage.setItem("locale", event.currentTarget.dataset.language);
  } catch {
    // Language pages remain independently reachable without storage access.
  }
});
