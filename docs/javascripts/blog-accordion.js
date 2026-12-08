/**
 * Turns MkDocs Material blog excerpt cards into smooth expandable accordions.
 * When a post uses `<!-- more -->`, expanding it fetches the full post content
 * from its standalone page once and caches it inline.
 */
(function () {
  const fullPostCache = new Map();

  function resolveRelativeUrls(container, baseUrl) {
    const attrs = ["src", "href", "poster"];
    attrs.forEach((attr) => {
      container.querySelectorAll(`[${attr}]`).forEach((el) => {
        const val = el.getAttribute(attr);
        if (
          !val ||
          val.startsWith("#") ||
          val.startsWith("mailto:") ||
          val.startsWith("tel:") ||
          val.startsWith("javascript:") ||
          val.startsWith("data:")
        ) {
          return;
        }
        try {
          el.setAttribute(attr, new URL(val, baseUrl).href);
        } catch (_) {
          // Keep original attribute if URL parsing fails
        }
      });
    });
  }

  async function loadFullPost(postUrl) {
    if (fullPostCache.has(postUrl)) {
      return fullPostCache.get(postUrl);
    }

    const response = await fetch(postUrl);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const html = await response.text();
    const doc = new DOMParser().parseFromString(html, "text/html");
    const inner =
      doc.querySelector(".md-content--post .md-content__inner") ||
      doc.querySelector(".md-content__inner");

    if (!inner) {
      throw new Error("Post content container not found");
    }

    const clone = inner.cloneNode(true);
    // Remove duplicate top-level h1 (already shown in the accordion header)
    const firstHeading = clone.querySelector("h1");
    if (firstHeading) {
      firstHeading.remove();
    }

    // Remove headerlink pilcrows if they look noisy or keep them functional
    resolveRelativeUrls(clone, postUrl);

    const contentHtml = clone.innerHTML;
    fullPostCache.set(postUrl, contentHtml);
    return contentHtml;
  }

  function createChevronIcon() {
    const span = document.createElement("span");
    span.className = "blog-accordion__chevron";
    span.setAttribute("aria-hidden", "true");
    span.innerHTML =
      '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>';
    return span;
  }

  function enhancePostCard(article, index) {
    if (article.dataset.accordionReady === "true") {
      return;
    }
    article.dataset.accordionReady = "true";

    const content = article.querySelector(".md-post__content");
    if (!content) {
      return;
    }

    const postHeader = article.querySelector(".md-post__header");
    const titleHeading = content.querySelector("h1, h2, h3");
    const titleLink = titleHeading ? titleHeading.querySelector("a") : null;
    const actionLink = content.querySelector(".md-post__action a");
    const postUrl =
      (actionLink && actionLink.href) || (titleLink && titleLink.href) || "";

    const titleText = titleHeading
      ? titleHeading.textContent.trim()
      : `Post ${index + 1}`;

    // Extract a short plain-text preview from the first paragraph if available
    const firstParagraph = content.querySelector("p");
    const previewText = firstParagraph ? firstParagraph.textContent.trim() : "";

    // Remove the original heading and "Continue reading" nav from inside body
    if (titleHeading) {
      titleHeading.remove();
    }
    const actionNav = content.querySelector(".md-post__action");
    const hasTruncatedExcerpt = Boolean(actionNav && postUrl);
    if (actionNav) {
      actionNav.remove();
    }

    // Build accordion header (div[role=button] avoids nesting metadata <a> tags inside <button>)
    const panelId = `blog-accordion-panel-${index}`;
    const headerBtn = document.createElement("div");
    headerBtn.setAttribute("role", "button");
    headerBtn.tabIndex = 0;
    headerBtn.className = "blog-accordion__header";
    headerBtn.setAttribute("aria-expanded", "false");
    headerBtn.setAttribute("aria-controls", panelId);

    const metaWrap = document.createElement("div");
    metaWrap.className = "blog-accordion__meta-wrap";

    if (postHeader) {
      // Prevent metadata links inside button from breaking valid HTML / clicking
      postHeader.querySelectorAll("a").forEach((a) => {
        a.addEventListener("click", (ev) => ev.stopPropagation());
      });
      metaWrap.appendChild(postHeader);
    }

    const titleEl = document.createElement("h2");
    titleEl.className = "blog-accordion__title";
    titleEl.textContent = titleText;
    metaWrap.appendChild(titleEl);

    if (previewText) {
      const previewEl = document.createElement("p");
      previewEl.className = "blog-accordion__preview";
      previewEl.textContent = previewText;
      metaWrap.appendChild(previewEl);
    }

    headerBtn.appendChild(metaWrap);
    headerBtn.appendChild(createChevronIcon());

    // Build collapsible panel
    const panel = document.createElement("div");
    panel.id = panelId;
    panel.className = "blog-accordion__panel";

    const panelInner = document.createElement("div");
    panelInner.className = "blog-accordion__panel-inner";

    const body = document.createElement("div");
    body.className = "blog-accordion__body";
    body.appendChild(content);

    const footer = document.createElement("div");
    footer.className = "blog-accordion__footer";

    if (postUrl) {
      const openLink = document.createElement("a");
      openLink.className = "blog-accordion__link";
      openLink.href = postUrl;
      openLink.textContent = "Open full page ↗";
      footer.appendChild(openLink);
    } else {
      footer.appendChild(document.createElement("span"));
    }

    const collapseBtn = document.createElement("button");
    collapseBtn.type = "button";
    collapseBtn.className = "blog-accordion__collapse-btn";
    collapseBtn.textContent = "Close ▲";
    footer.appendChild(collapseBtn);

    body.appendChild(footer);
    panelInner.appendChild(body);
    panel.appendChild(panelInner);

    article.classList.add("blog-accordion");
    article.innerHTML = "";
    article.appendChild(headerBtn);
    article.appendChild(panel);

    let fullLoaded = !hasTruncatedExcerpt;
    let isLoading = false;

    async function setOpen(open) {
      article.classList.toggle("is-open", open);
      headerBtn.setAttribute("aria-expanded", String(open));

      if (open && !fullLoaded && !isLoading && postUrl) {
        isLoading = true;
        const loadingEl = document.createElement("p");
        loadingEl.className = "blog-accordion__loading";
        loadingEl.textContent = "Loading full post...";
        content.appendChild(loadingEl);

        try {
          const fullHtml = await loadFullPost(postUrl);
          content.innerHTML = fullHtml;
          fullLoaded = true;
        } catch (_) {
          loadingEl.remove();
        } finally {
          isLoading = false;
        }
      }
    }

    headerBtn.addEventListener("click", (ev) => {
      if (ev.target.closest("a")) {
        return;
      }
      const nextOpen = !article.classList.contains("is-open");
      setOpen(nextOpen);
    });

    headerBtn.addEventListener("keydown", (ev) => {
      if (ev.target !== headerBtn) {
        return;
      }
      if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault();
        const nextOpen = !article.classList.contains("is-open");
        setOpen(nextOpen);
      }
    });

    collapseBtn.addEventListener("click", () => {
      setOpen(false);
      headerBtn.focus();
    });
  }

  function initBlogAccordions() {
    const posts = document.querySelectorAll("article.md-post.md-post--excerpt");
    posts.forEach((article, index) => enhancePostCard(article, index));
  }

  if (typeof document$ !== "undefined" && document$.subscribe) {
    document$.subscribe(initBlogAccordions);
  } else if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initBlogAccordions);
  } else {
    initBlogAccordions();
  }
})();
