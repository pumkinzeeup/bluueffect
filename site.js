
(() => {
  let db = null;
  let cat = "HOME";

  const root = document.querySelector("#posts");
  const heading = document.querySelector("#heading");

  // 중복 요청 방지
  const pendingReactions = new Set();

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
    "🩵", "💙", "🌸", "🐽", "🪽",
    "🫪", "😂", "🥹", "😭", "😍",
    "🥰", "😎", "🤓", "🚶", "☺️",
    "👍", "🧎‍♀️‍➡️", "👏", "🙌", "🫶",
    "🔥", "😻", "🥳", "💯", "🎉",
    "🐈", "🐈‍⬛", "🌈", "🍀", "🐱"
  ];

  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));

  // X 게시물 링크인지 확인
  function isXPostUrl(url) {
    const hosts = [
      "x.com", "www.x.com", "mobile.x.com",
      "twitter.com", "www.twitter.com", "mobile.twitter.com"
    ];

    return hosts.includes(url.hostname.toLowerCase()) &&
      /^\/[^/]+\/status\/\d+/i.test(url.pathname);
  }

  // X 공식 임베드 스크립트 로드
  function loadXWidgets(container) {
    if (window.twttr?.widgets?.load) {
      window.twttr.widgets.load(container);
      return;
    }

    let script = document.querySelector("script[data-x-widgets]");

    if (script) {
      script.addEventListener("load", () => {
        window.twttr?.widgets?.load(container);
      }, { once: true });
      return;
    }

    script = document.createElement("script");
    script.src = "https://platform.x.com/widgets.js";
    script.async = true;
    script.charset = "utf-8";
    script.dataset.xWidgets = "true";
    script.onload = () => window.twttr?.widgets?.load(container);
    script.onerror = () => console.error("X widgets.js could not be loaded.");
    document.head.appendChild(script);
  }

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

  // 반응 영역 생성
  function renderReactionBar(postId, reactions) {
    const counts = {};

    reactions.forEach(reaction => {
      counts[reaction.emoji] =
        (counts[reaction.emoji] || 0) + 1;
    });

    const emojis = Object.keys(counts);

    return `
      <div class="reaction-area" data-post-id="${esc(postId)}">

        <div class="reaction-list">
          ${emojis.map(emoji => {
            const mine = reactions.some(
              r => r.emoji === emoji &&
                   r.visitor_id === visitorId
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

  // 서버 데이터로 반응 영역 갱신
  async function refreshReactionBar(postId) {
    const area = [...root.querySelectorAll(".reaction-area")]
      .find(el => el.dataset.postId === postId);

    if (!area) return;

    const reactions = await getReactions(postId);

    if (reactions === null) return;

    const temp = document.createElement("div");
    temp.innerHTML = renderReactionBar(postId, reactions);

    if (area.isConnected) {
      area.replaceWith(temp.firstElementChild);
    }
  }

  // 현재 화면에서 특정 이모지 버튼 찾기
  function findReactionButton(area, emoji) {
    return [...area.querySelectorAll("[data-react-emoji]")]
      .find(button => button.dataset.reactEmoji === emoji);
  }

  // 화면에 즉시 반응 적용
  function updateReactionUI(postId, emoji, shouldReact) {
    const area = [...root.querySelectorAll(".reaction-area")]
      .find(el => el.dataset.postId === postId);

    if (!area) return;

    const list = area.querySelector(".reaction-list");
    let button = findReactionButton(area, emoji);

    if (shouldReact) {
      if (button) {
        const count = button.querySelector(".reaction-count");
        count.textContent = Number(count.textContent) + 1;
      } else {
        button = document.createElement("button");
        button.type = "button";
        button.className = "reaction-button";
        button.dataset.reactEmoji = emoji;
        button.innerHTML = `
          <span>${esc(emoji)}</span>
          <span class="reaction-count">1</span>
        `;
        list.appendChild(button);
      }

      button.classList.add("mine");
      button.setAttribute("aria-pressed", "true");

    } else {
      if (!button) return;

      const count = button.querySelector(".reaction-count");
      const nextCount = Number(count.textContent) - 1;

      if (nextCount <= 0) {
        button.remove();
      } else {
        count.textContent = nextCount;
        button.classList.remove("mine");
        button.setAttribute("aria-pressed", "false");
      }
    }
  }

  // 반응 저장 및 취소
  async function toggleReaction(postId, emoji, shouldReact) {
    const key = `${postId}:${emoji}`;

    if (pendingReactions.has(key)) return;

    pendingReactions.add(key);

    // 먼저 화면 변경
    updateReactionUI(postId, emoji, shouldReact);

    try {
      let result;

      if (shouldReact) {
        result = await db
          .from("post_reactions")
          .insert({
            post_id: postId,
            emoji: emoji,
            visitor_id: visitorId
          });
      } else {
        result = await db
          .from("post_reactions")
          .delete()
          .eq("post_id", postId)
          .eq("emoji", emoji)
          .eq("visitor_id", visitorId);
      }

      if (result.error && result.error.code !== "23505") {
        throw result.error;
      }

    } catch (error) {
      console.error("Reaction save error:", error);

      alert("반응을 저장하지 못했습니다. 다시 시도해 주세요.");

      // 실패하면 서버 데이터로 복구
      await refreshReactionBar(postId);

    } finally {
      pendingReactions.delete(key);
    }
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
      let xPost = false;

      try {
        const url = new URL(p.link_url);

        if (["http:", "https:"].includes(url.protocol)) {
          link = url.href;
          xPost = isXPostUrl(url);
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
            xPost
              ? `
                <div class="x-embed">
                  <blockquote class="twitter-tweet" data-align="center">
                    <a href="${esc(link)}"></a>
                  </blockquote>
                </div>
              `
              : link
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

    // 동적으로 추가된 X 게시물 임베드 처리
    if (root.querySelector(".x-embed")) {
      loadXWidgets(root);
    }

    // 각 게시글 반응 불러오기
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

  // 반응 버튼 이벤트
  root.addEventListener("click", async e => {

    // 이모지 선택창 열기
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

    // 이모지 선택
    const choice = e.target.closest("[data-pick-emoji]");

    if (choice) {
      const area = choice.closest(".reaction-area");
      const postId = area.dataset.postId;
      const emoji = choice.dataset.pickEmoji;

      const existingButton = findReactionButton(area, emoji);

      const alreadyReacted =
        existingButton?.classList.contains("mine") || false;

      const shouldReact = !alreadyReacted;

      area.querySelector(".reaction-picker").classList.add("hidden");

      area.querySelector(".reaction-add")
        .setAttribute("aria-expanded", "false");

      await toggleReaction(postId, emoji, shouldReact);

      return;
    }

    // 이미 표시된 반응 버튼
    const reactionButton = e.target.closest("[data-react-emoji]");

    if (reactionButton) {
      const area = reactionButton.closest(".reaction-area");
      const postId = area.dataset.postId;
      const emoji = reactionButton.dataset.reactEmoji;

      const alreadyReacted =
        reactionButton.classList.contains("mine");

      await toggleReaction(postId, emoji, !alreadyReacted);
    }
  });

  // 바깥 클릭 시 선택창 닫기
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

  // 10초마다 다른 방문자의 반응 동기화
  setInterval(() => {
    if (!document.hidden && db) {
      root.querySelectorAll(".reaction-area").forEach(area => {
        refreshReactionBar(area.dataset.postId);
      });
    }
  }, 10000);

})();
