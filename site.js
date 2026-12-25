(() => {
  let db = null;
  let cat = "HOME";

  const root = document.querySelector("#posts");
  const heading = document.querySelector("#heading");

  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));

  // HTML 서식 안전하게 정리
  function sanitizeHTML(html) {
    const doc = new DOMParser().parseFromString(
      String(html || ""),
      "text/html"
    );

    const allowed = [
      "B", "STRONG", "I", "EM", "U", "S", "STRIKE",
      "P", "BR", "DIV", "SPAN", "FONT",
      "UL", "OL", "LI", "H2", "H3", "H4",
      "BLOCKQUOTE", "A"
    ];

    function clean(node) {
      [...node.childNodes].forEach(child => {

        if (child.nodeType === 1) {

          if (!allowed.includes(child.tagName)) {
            child.replaceWith(...child.childNodes);
            return;
          }

          [...child.attributes].forEach(attr => {
            const name = attr.name.toLowerCase();

            if (
              name !== "style" &&
              !(child.tagName === "A" && name === "href")
            ) {
              child.removeAttribute(attr.name);
            }
          });

          if (child.tagName === "A") {
            try {
              const url = new URL(
                child.getAttribute("href"),
                location.href
              );

              if (!["http:", "https:", "mailto:"].includes(url.protocol)) {
                child.removeAttribute("href");
              }
            } catch {
              child.removeAttribute("href");
            }

            child.setAttribute("target", "_blank");
            child.setAttribute("rel", "noopener noreferrer");
          }

          if (child.hasAttribute("style")) {
            const style = child.style;
            const safe = [];

            [
              "color",
              "background-color",
              "font-size",
              "text-align",
              "font-weight",
              "font-style",
              "text-decoration"
            ].forEach(prop => {
              const value = style.getPropertyValue(prop);

              if (
                value &&
                !/url|expression|javascript/i.test(value)
              ) {
                safe.push(`${prop}:${value}`);
              }
            });

            if (safe.length) {
              child.setAttribute("style", safe.join(";"));
            } else {
              child.removeAttribute("style");
            }
          }

          clean(child);
        }
      });
    }

    clean(doc.body);

    return doc.body.innerHTML;
  }

  async function load() {

    if (
      !window.SUPABASE_URL ||
      !window.SUPABASE_PUBLISHABLE_KEY
    ) {
      root.innerHTML =
        '<p class="loading">SUPABASE CONFIG REQUIRED</p>';
      return;
    }

    db ||= supabase.createClient(
      window.SUPABASE_URL,
      window.SUPABASE_PUBLISHABLE_KEY
    );

    heading.textContent = cat;

    root.innerHTML =
      '<p class="loading">LOADING ARCHIVE...</p>';

    const { data, error } = await db
      .from("posts")
      .select("id,category,title,content,image_url,link_url,created_at")
      .eq("category", cat)
      .eq("published", true)
      .order("sort_order")
      .order("created_at", { ascending: false });

    if (error) {
      console.error(error);

      root.innerHTML =
        '<p class="loading">ARCHIVE CONNECTION ERROR</p>';

      return;
    }

    root.innerHTML = data.length
      ? data.map(p => {

          let link = "";

          try {
            const url = new URL(p.link_url);

            if (["http:", "https:"].includes(url.protocol)) {
              link = url.href;
            }
          } catch {}

          return `
            <article class="post">

              <div class="meta">
                ${esc(p.category)}
                <time>
                  ${new Date(p.created_at).toLocaleDateString("ko-KR")}
                </time>
              </div>

              <h2>${esc(p.title)}</h2>

              ${
                p.image_url
                  ? `<img src="${esc(p.image_url)}" alt="">`
                  : ""
              }

              <div class="body">
                ${sanitizeHTML(p.content || "")}
              </div>

              ${
                link
                  ? `
                    <a
                      class="external"
                      href="${esc(link)}"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      OPEN LINK ↗
                    </a>
                  `
                  : ""
              }

            </article>
          `;

        }).join("")
      : '<p class="loading">NO RECORDS FOUND.</p>';
  }

  // 탭 전환
  document.querySelectorAll(".tab").forEach(button => {

    button.addEventListener("click", () => {

      cat = button.dataset.cat;

      document.querySelectorAll(".tab").forEach(tab => {
        tab.classList.toggle("active", tab === button);
      });

      load();
    });

  });

  // 첫 화면
  load();

  // 다른 탭에서 저장한 내용도 다시 불러올 수 있도록
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      load();
    }
  });

})();
