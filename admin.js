(() => {
let db = null;
let cache = [];

const $ = id => document.getElementById(id);

const msg = (id, text) => {
  $(id).textContent = text;
};

function connect() {
  if (
    !window.SUPABASE_URL ||
    !window.SUPABASE_PUBLISHABLE_KEY
  ) {
    msg("login-msg", "config.js 설정을 확인해 주세요.");
    return false;
  }

  db ||= supabase.createClient(
    window.SUPABASE_URL,
    window.SUPABASE_PUBLISHABLE_KEY
  );

  return true;
}

function cleanHTML(html) {
  const doc = new DOMParser().parseFromString(html, "text/html");

  const allowed = [
    "B","STRONG","I","EM","U","S","STRIKE",
    "P","BR","DIV","SPAN","FONT",
    "UL","OL","LI","H2","H3","H4",
    "BLOCKQUOTE","A"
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
            const u = new URL(child.getAttribute("href"), location.href);

            if (!["http:","https:","mailto:"].includes(u.protocol)) {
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

          ["color","background-color","font-size","text-align","font-weight","font-style","text-decoration"].forEach(prop => {
            const value = style.getPropertyValue(prop);

            if (value && !/url|expression|javascript/i.test(value)) {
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

function editorCommand(command, value = null) {
  $("content-editor").focus();
  document.execCommand(command, false, value);
}

document.querySelectorAll("[data-cmd]").forEach(button => {
  button.addEventListener("click", () => {
    editorCommand(button.dataset.cmd);
  });
});

$("font-size").addEventListener("change", e => {
  if (!e.target.value) return;

  $("content-editor").focus();

  const selection = window.getSelection();

  if (!selection.rangeCount || selection.isCollapsed) {
    msg("save-msg", "크기를 변경할 글자를 먼저 선택해 주세요.");
    e.target.value = "";
    return;
  }

  const range = selection.getRangeAt(0);
  const span = document.createElement("span");

  span.style.fontSize = e.target.value;

  try {
    range.surroundContents(span);
  } catch {
    const fragment = range.extractContents();
    span.appendChild(fragment);
    range.insertNode(span);
  }

  selection.removeAllRanges();
  e.target.value = "";
});

$("text-color").addEventListener("input", e => {
  editorCommand("foreColor", e.target.value);
});

$("highlight-color").addEventListener("input", e => {
  editorCommand("hiliteColor", e.target.value);
});

$("insert-link").addEventListener("click", () => {
  const url = prompt("삽입할 링크 주소를 입력하세요.");

  if (!url) return;

  try {
    const u = new URL(url);

    if (!["http:","https:"].includes(u.protocol)) {
      alert("http 또는 https 주소만 사용할 수 있습니다.");
      return;
    }

    editorCommand("createLink", u.href);
  } catch {
    alert("올바른 URL을 입력해 주세요.");
  }
});

$("content-editor").addEventListener("paste", e => {
  e.preventDefault();

  const text = e.clipboardData.getData("text/plain");

  document.execCommand(
    "insertText",
    false,
    text
  );
});

async function list() {
  const {data,error} = await db
    .from("posts")
    .select("*")
    .order("created_at", {ascending:false});

  if (error) {
    $("post-list").textContent = error.message;
    return;
  }

  cache = data || [];

  $("post-list").innerHTML = cache.map(p => `
    <div class="postrow">
      <span>${escapeHTML(p.category)} · ${escapeHTML(p.title)}</span>
      <span>
        <button type="button" data-edit="${p.id}">EDIT</button>
        <button type="button" data-del="${p.id}">DELETE</button>
      </span>
    </div>
  `).join("") || "No posts yet.";
}

function escapeHTML(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;",
    "<":"&lt;",
    ">":"&gt;",
    '"':"&quot;",
    "'":"&#39;"
  }[c]));
}

async function show() {
  $("login").classList.add("hidden");
  $("editor").classList.remove("hidden");
  await list();
}

$("login-form").onsubmit = async e => {
  e.preventDefault();

  if (!connect()) return;

  const {error} = await db.auth.signInWithPassword({
    email:$("email").value,
    password:$("password").value
  });

  if (error) {
    msg("login-msg", error.message);
  } else {
    await show();
  }
};

$("logout").onclick = async () => {
  await db.auth.signOut();
  location.reload();
};

$("new-post").onclick = () => {
  $("post-form").reset();
  $("post-id").value = "";
  $("content-editor").innerHTML = "";
  $("published").checked = true;
  msg("save-msg", "");
  window.scrollTo(0, 0);
};

$("post-list").onclick = async e => {

  if (e.target.dataset.edit) {
    const p = cache.find(x => x.id === e.target.dataset.edit);

    if (!p) return;

    $("post-id").value = p.id;
    $("category").value = p.category;
    $("title").value = p.title;
    $("content-editor").innerHTML = cleanHTML(p.content || "");
    $("link").value = p.link_url || "";
    $("published").checked = p.published;

    window.scrollTo(0, 0);
  }

  if (e.target.dataset.del) {
    if (!confirm("Delete this post?")) return;

    const {error} = await db
      .from("posts")
      .delete()
      .eq("id", e.target.dataset.del);

    msg("save-msg", error ? error.message : "Deleted.");

    await list();
  }
};

$("post-form").onsubmit = async e => {
  e.preventDefault();

  const id = $("post-id").value;

  let image_url = id
    ? cache.find(p => p.id === id)?.image_url || null
    : null;

  const file = $("image").files[0];

  if (file) {
    const ext = (file.name.split(".").pop() || "jpg")
      .replace(/[^a-z0-9]/gi, "");

    const path = Date.now() + "-" +
      crypto.randomUUID() + "." + ext;

    const {error} = await db.storage
      .from("images")
      .upload(path, file);

    if (error) {
      msg("save-msg", error.message);
      return;
    }

    image_url = db.storage
      .from("images")
      .getPublicUrl(path).data.publicUrl;
  }

  const payload = {
    category:$("category").value,
    title:$("title").value.trim(),
    content:cleanHTML($("content-editor").innerHTML),
    image_url,
    link_url:$("link").value.trim() || null,
    published:$("published").checked,
    updated_at:new Date().toISOString()
  };

  const result = id
    ? await db.from("posts").update(payload).eq("id", id)
    : await db.from("posts").insert(payload);

  msg("save-msg", result.error ? result.error.message : "Saved.");

  if (!result.error) {
    $("post-form").reset();
    $("post-id").value = "";
    $("content-editor").innerHTML = "";
    $("published").checked = true;
    await list();
  }
};

$("pw-form").onsubmit = async e => {
  e.preventDefault();

  if (
    $("pw1").value.length < 8 ||
    $("pw1").value !== $("pw2").value
  ) {
    msg("pw-msg", "비밀번호는 8자 이상이며 두 칸이 일치해야 합니다.");
    return;
  }

  const {error} = await db.auth.updateUser({
    password:$("pw1").value
  });

  msg("pw-msg", error ? error.message : "비밀번호를 변경했습니다.");

  if (!error) $("pw-form").reset();
};

if (
  window.SUPABASE_URL &&
  window.SUPABASE_PUBLISHABLE_KEY
) {
  db = supabase.createClient(
    window.SUPABASE_URL,
    window.SUPABASE_PUBLISHABLE_KEY
  );

  db.auth.getSession().then(({data}) => {
    if (data.session) show();
  });
}

})();
