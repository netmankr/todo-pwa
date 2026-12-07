const KEY = "todos-v1";
let todos = JSON.parse(localStorage.getItem(KEY) || "[]");
let filter = "all";

const $ = (id) => document.getElementById(id);
const save = () => localStorage.setItem(KEY, JSON.stringify(todos));

function render() {
  const list = $("list");
  list.innerHTML = "";
  const shown = todos.filter((t) =>
    filter === "all" ? true : filter === "done" ? t.done : !t.done);

  for (const t of shown) {
    const li = document.createElement("li");
    if (t.done) li.className = "done";

    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = t.done;
    cb.onchange = () => { t.done = cb.checked; save(); render(); };

    const span = document.createElement("span");
    span.textContent = t.text; // textContent: XSS 방지
    span.ondblclick = () => {
      const next = prompt("수정", t.text);
      if (next && next.trim()) { t.text = next.trim(); save(); render(); }
    };

    const del = document.createElement("button");
    del.className = "del";
    del.textContent = "✕";
    del.setAttribute("aria-label", "삭제");
    del.onclick = () => { todos = todos.filter((x) => x.id !== t.id); save(); render(); };

    li.append(cb, span, del);
    list.append(li);
  }

  $("empty").hidden = shown.length > 0;
  $("count").textContent = `남은 할 일 ${todos.filter((t) => !t.done).length}개`;
  document.querySelectorAll("#filters button").forEach((b) =>
    b.classList.toggle("active", b.dataset.filter === filter));
}

$("form").onsubmit = (e) => {
  e.preventDefault();
  const text = $("input").value.trim();
  if (!text) return;
  todos.unshift({ id: Date.now() + Math.random(), text, done: false });
  $("input").value = "";
  save(); render();
};

$("filters").onclick = (e) => {
  if (e.target.dataset.filter) { filter = e.target.dataset.filter; render(); }
};

$("clear").onclick = () => { todos = todos.filter((t) => !t.done); save(); render(); };

render();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
