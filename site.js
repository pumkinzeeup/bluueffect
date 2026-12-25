(() => {
  let db = null;
  let cat = "HOME";

  const root = document.querySelector("#posts");
  const heading = document.querySelector("#heading");

  // 방문자 고유 ID
  function getVisitorId() {
    let id = localStorage.getItem("bluueffect_visitor_id");

    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem("bluueffect_visitor_id", id);
    }

    return id;
  }

  const visitorId = getVisitorId();

  // 선택 가능한 이모지
  const EMOJIS = [
    "❤️", "💙", "💜", "🖤", "🤍",
    "😀", "😂", "🥹", "😭", "😍",
    "🥰", "😎", "🤔", "😮", "😴",
    "👍", "👎", "👏", "🙌", "🫶",
    "🔥", "✨", "⭐", "💯", "🎉",
    "👀", "💌", "🌈", "🍀", "🐱"
  ];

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

  // 반응 데이터 불러오기
  async function getReactions(postId) {
    const { data, error } = await db
      .from("post_reactions")
      .select("emoji,visitor_id")
      .eq("post_id", postId);

    if (error) {
      console.error("Reaction loading error:", error);
      return null;
    }

    return data || [];
  }

  // 게시글 반응 영역 생성
  function renderReactionBar(postId, reactions) {
    const counts = {};

    reactions.forEach(reaction => {
      counts[reaction.emoji] = (counts[reaction.emoji] || 0) + 1;
    });

    const emojis = Object.keys(counts);

    return `
      <div class="reaction-area" data-post-id="${esc(postId)}">

        <div class="reaction-list">
          ${emojis.map(emoji => {
            const mine = reactions.some(
              r => r.emoji === emoji && r.visitor_id === visitorId
            );

            return `
              <button
                type="button"
                class="reaction-button ${mine ? "mine" : ""}"
                data-react-emoji="${esc(emoji)}"
                aria-pressed="${mine}"
              >
                <span>${esc(emoji)}</span>
                <span class="reaction-count">${counts[emoji]}</span>
              </button>
            `;
          }).join("")}
        </div>

        <div class="reaction-picker-wrap">
          <button
            type="button"
            class="reaction-add"
            aria-label="이모지 반응 추가"
            aria-expanded="false"
          >＋</button>

          <div class="reaction-picker hidden">
            ${EMOJIS.map(emoji => `
              <button
                type="button"
                class="emoji-choice"
                data-pick-emoji="${emoji}"
                aria-label="${emoji}"
              >${emoji}</button>
            `).join("")}
          </div>
        </div>

      </div>
    `;
  }

  // 특정 게시글 반응 새로고침
  async function refreshReactionBar(postId) {
    const area = root.querySelector(
      `.reaction-area[data-post-id="${postId}"]`
    );

    if (!area) return;

    const reactions = await getReactions(postId);

    if (reactions === null) return;

    const temp = document.createElement("div");
    temp.innerHTML = renderReactionBar(postId, reactions);

    area.replaceWith(temp.firstElementChild);
  }

  // 반응 추가
  async function addReaction(postId, emoji, button) {
    button.disabled = true;

    const { error } = await db
      .from("post_reactions")
      .insert({
        post_id: postId,
        emoji: emoji,
        visitor_id: visitorId
      });

    if (error && error.code !== "23505") {
      console.error(error);
      alert("반응을 저장하지 못했습니다.");
    }

    await refreshReactionBar(postId);
  }

  // 반응 취소
  async function removeReaction(postId, emoji, button) {
    button.disabled = true;

    const { error } = await db
      .from("post_reactions")
      .delete()
      .eq("post_id", postId)
      .eq("emoji", emoji)
      .eq("visitor_id", visitorId);

    if (error) {
      console.error(error);
      alert("반응을 취소하지 못했습니다.");
    }

    await refreshReactionBar(postId);
  }

  // 게시글 불러오기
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

    if (!data.length) {
      root.innerHTML =
        '<p class="loading">NO RECORDS FOUND.</p>';
      return;
    }

    root.innerHTML = data.map(p => {
      let link = "";

      try {
        const url = new URL(p.link_url);

        if (["http:", "https:"].includes(url.protocol)) {
          link = url.href;
        }
      } catch {}

      return `
        <article class="post" data-post-id="${esc(p.id)}">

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

          <div class="reaction-loading">REACTIONS...</div>

        </article>
      `;
    }).join("");

    // 각 게시글의 반응 불러오기
    for (const post of data) {
      const area = root.querySelector(
        `.post[data-post-id="${post.id}"]`
      );

      if (!area) continue;

      const reactions = await getReactions(post.id);

      if (reactions === null) {
        area.querySelector(".reaction-loading").textContent =
          "REACTIONS UNAVAILABLE";
        continue;
      }

      area.querySelector(".reaction-loading").outerHTML =
        renderReactionBar(post.id, reactions);
    }
  }

  // 이모지 반응 버튼 클릭
  root.addEventListener("click", async e => {
    const addButton = e.target.closest(".reaction-add");

    if (addButton) {
      const wrap = addButton.closest(".reaction-picker-wrap");
      const picker = wrap.querySelector(".reaction-picker");
      const isOpen = !picker.classList.contains("hidden");

      root.querySelectorAll(".reaction-picker").forEach(p => {
        p.classList.add("hidden");
      });

      root.querySelectorAll(".reaction-add").forEach(b => {
        b.setAttribute("aria-expanded", "false");
      });

      if (!isOpen) {
        picker.classList.remove("hidden");
        addButton.setAttribute("aria-expanded", "true");
      }

      return;
    }

    const choice = e.target.closest("[data-pick-emoji]");

    if (choice) {
      const area = choice.closest(".reaction-area");
      const postId = area.dataset.postId;
      const emoji = choice.dataset.pickEmoji;

      const existing = await getReactions(postId);

      if (existing === null) return;

      const alreadyReacted = existing.some(
        r => r.emoji === emoji && r.visitor_id === visitorId
      );

      if (alreadyReacted) {
        const button = choice;
        await removeReaction(postId, emoji, button);
      } else {
        await addReaction(postId, emoji, choice);
      }

      return;
    }

    const reactionButton = e.target.closest("[data-react-emoji]");

    if (reactionButton) {
      const area = reactionButton.closest(".reaction-area");
      const postId = area.dataset.postId;
      const emoji = reactionButton.dataset.reactEmoji;

      const existing = await getReactions(postId);

      if (existing === null) return;

      const alreadyReacted = existing.some(
        r => r.emoji === emoji && r.visitor_id === visitorId
      );

      if (alreadyReacted) {
        await removeReaction(postId, emoji, reactionButton);
      } else {
        await addReaction(postId, emoji, reactionButton);
      }
    }
  });

  // 바깥을 누르면 선택창 닫기
  document.addEventListener("click", e => {
    if (!e.target.closest(".reaction-picker-wrap")) {
      root.querySelectorAll(".reaction-picker").forEach(p => {
        p.classList.add("hidden");
      });

      root.querySelectorAll(".reaction-add").forEach(b => {
        b.setAttribute("aria-expanded", "false");
      });
    }
  });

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

  // 다른 탭에서 돌아오면 새로고침
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      load();
    }
  });

  // 첫 화면
  load();

  // 다른 방문자의 반응도 주기적으로 갱신
  setInterval(() => {
    if (!document.hidden && db) {
      root.querySelectorAll(".reaction-area").forEach(area => {
        refreshReactionBar(area.dataset.postId);
      });
    }
  }, 10000);

})();
