// SW검증팀 내부세미나 평가 페이지 (2026-12-07) — GitHub Pages 와 HRM(/pub/seminar/)이 같이 쓰는 정적 화면
//   링크 ?s=<비밀 코드>. 이름 + 4자리 비밀번호로 들어오고, 점수를 고를 때마다 서버 PC 에 저장(자동 저장) → 끊겨도 이어서
//   저장할 곳 = config.js 의 window.SURVEY_API (비면 이 화면과 같은 주소). 외부 라이브러리·인라인 스크립트 없음
"use strict";
(function () {
  const $ = (s, r) => (r || document).querySelector(s);
  const main = $("#main");
  const bar = $("#savebar");
  const token = new URLSearchParams(location.search).get("s") || "";
  const API = (window.SURVEY_API || location.origin + location.pathname.replace(/\/[^/]*$/, "")).replace(/\/+$/, "") + "/api/s/" + encodeURIComponent(token);
  const st = { cfg: null, session: null, name: "", answers: {}, own: [], cur: 0, submittedAt: null, dirty: false, saving: false, savedAt: null, err: "", timer: null, retry: 0, view: "talk" };

  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === "class") e.className = v;
      else if (k === "text") e.textContent = v;
      else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? "" : v);
    }
    for (const c of kids.flat(Infinity)) if (c !== null && c !== undefined && c !== false) e.append(c instanceof Node ? c : document.createTextNode(String(c)));
    return e;
  }
  const fill = (el, ...kids) => {
    el.replaceChildren();
    for (const c of kids.flat(Infinity)) if (c !== null && c !== undefined && c !== false) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  };
  const hm = (iso) => {
    const d = new Date(iso);
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")}`;
  };
  // 이 기기에 저장 못 한 점수를 잠깐 남겨 둔다 (끊겼을 때)
  const localKey = () => `seminar:${token}:${st.name}`;
  const keepLocal = () => {
    try {
      localStorage.setItem(localKey(), JSON.stringify({ at: Date.now(), answers: st.answers }));
    } catch (_) {
      /* 못 써도 됨 */
    }
  };
  const dropLocal = () => {
    try {
      localStorage.removeItem(localKey());
    } catch (_) {
      /* 무시 */
    }
  };
  const readLocal = () => {
    try {
      return JSON.parse(localStorage.getItem(localKey()) || "null");
    } catch (_) {
      return null;
    }
  };

  async function call(path, body) {
    const r = await fetch(API + path, body ? { method: "POST", headers: { "Content-Type": "text/plain;charset=UTF-8" }, body: JSON.stringify(body), cache: "no-store" } : { cache: "no-store" });
    let j = null;
    try {
      j = await r.json();
    } catch (_) {
      j = null;
    }
    if (!r.ok) {
      const e = new Error((j && j.detail) || `서버 응답 ${r.status}`);
      e.status = r.status;
      e.code = j && j.code;
      throw e;
    }
    return j;
  }

  // ------------------------------------------------------------ 시작
  async function boot() {
    if (!token) return fill(main, h("div", { class: "card warn" }, "평가 링크가 잘못되었습니다. 받은 링크를 그대로 여세요."));
    try {
      st.cfg = await call("");
    } catch (err) {
      return fill(main, h("div", { class: "card warn" }, err.status === 404 ? "평가 링크가 잘못되었거나 지워진 세미나입니다." : `서버에 연결할 수 없습니다. 잠시 뒤 다시 열어 주세요. (${err.message})`));
    }
    document.title = `${st.cfg.title} 평가`;
    $("#sub").textContent = `${st.cfg.title} · ${st.cfg.heldOn}`;
    if (st.cfg.status !== "open") return fill(main, h("div", { class: "card warn" }, st.cfg.status === "closed" ? "평가가 마감되었습니다. 감사합니다." : "아직 평가를 시작하지 않았습니다. 담당자가 시작하면 다시 열어 주세요."));
    showLogin();
  }

  function showLogin(msg) {
    const name = h("input", { id: "name", autocomplete: "name", maxlength: "40", placeholder: "예: 홍길동", required: true });
    if (st.name) name.value = st.name;
    const pin = h("input", { id: "pin", type: "password", inputmode: "numeric", pattern: "[0-9]{4}", maxlength: "4", autocomplete: "off", placeholder: "숫자 4자리", required: true });
    const show = h("button", { type: "button", class: "eye", "aria-label": "비밀번호 보기", onclick: () => ((pin.type = pin.type === "password" ? "text" : "password"), (show.textContent = pin.type === "password" ? "보기" : "가리기")) }, "보기");
    const err = h("p", { class: "err", hidden: !msg, text: msg || "" });
    const go = h("button", { type: "submit", class: "primary wide" }, "평가 시작");
    const form = h(
      "form",
      { class: "card login", onsubmit: async (e) => {
        e.preventDefault();
        if (!/^\d{4}$/.test(pin.value)) return ((err.textContent = "비밀번호는 숫자 4자리입니다."), (err.hidden = false));
        go.disabled = true;
        go.textContent = "확인 중…";
        try {
          const r = await call("/login", { name: name.value.trim(), pin: pin.value });
          st.session = r.session;
          st.name = r.name;
          st.own = r.own || [];
          st.answers = r.answers || {};
          st.submittedAt = r.submittedAt;
          st.savedAt = r.savedAt;
          // 저장 못 하고 끊긴 점수가 이 기기에 있으면 이어 붙인다
          const loc = readLocal();
          if (loc && loc.answers && (!r.savedAt || loc.at > Date.parse(r.savedAt))) {
            st.answers = loc.answers;
            st.dirty = true;
            queueSave(0);
          }
          const first = talks().findIndex((t) => !doneOf(t));
          st.cur = first < 0 ? 0 : first;
          st.view = first < 0 && !st.submittedAt ? "review" : "talk";
          if (r.created) toast("처음 들어왔습니다. 방금 넣은 4자리가 비밀번호입니다 — 이어서 할 때 쓰세요.");
          else if (r.pinSet) toast("비밀번호를 새로 정했습니다.");
          else toast(`${r.name} 님, 이어서 하세요.`);
          render();
        } catch (e2) {
          err.textContent = e2.message;
          err.hidden = false;
          go.disabled = false;
          go.textContent = "평가 시작";
        }
      } },
      st.cfg.intro ? h("p", { class: "intro", text: st.cfg.intro }) : null,
      h("p", { class: "muted small" }, `발표 ${st.cfg.talks.length}개 · 항목 ${st.cfg.items.length}개 · 항목마다 0~10점 (2점 단위). 본인 발표는 나오지 않습니다.`),
      h("label", { class: "field", for: "name" }, "이름", name),
      h("label", { class: "field", for: "pin" }, "비밀번호 (숫자 4자리)", h("span", { class: "pinrow" }, pin, show)),
      h("p", { class: "muted small" }, "처음이면 지금 넣은 4자리가 비밀번호가 됩니다. 중간에 끊기면 같은 이름·4자리로 다시 들어와 이어서 하세요. 점수는 고를 때마다 저장됩니다."),
      err,
      go,
    );
    fill(main, form);
    (st.name ? pin : name).focus();
  }

  // ------------------------------------------------------------ 평가
  const talks = () => st.cfg.talks.filter((t) => !st.own.includes(t.ord));
  const entry = (t) => (st.answers[t.ord] = st.answers[t.ord] || { skip: false, v: st.cfg.items.map(() => null) });
  const doneOf = (t) => {
    const e = st.answers[t.ord];
    return Boolean(e && (e.skip || (Array.isArray(e.v) && e.v.length === st.cfg.items.length && e.v.every((n) => n !== null && n !== undefined))));
  };
  const totalOf = (t) => {
    const e = st.answers[t.ord];
    return e && !e.skip && Array.isArray(e.v) && e.v.every((n) => n !== null && n !== undefined) ? e.v.reduce((s, n) => s + n, 0) : null;
  };

  function render() {
    const list = talks();
    const done = list.filter(doneOf).length;
    const nav = h(
      "nav",
      { class: "chips", "aria-label": "발표 고르기" },
      list.map((t, i) => h("button", { type: "button", class: `chip${doneOf(t) ? " done" : ""}${st.view === "talk" && i === st.cur ? " on" : ""}`, title: `${t.ord}번 ${t.name}`, onclick: () => ((st.cur = i), (st.view = "talk"), render(), window.scrollTo(0, 0)) }, String(t.ord))),
      h("button", { type: "button", class: `chip end${st.view === "review" ? " on" : ""}`, onclick: () => ((st.view = "review"), render(), window.scrollTo(0, 0)) }, "제출"),
    );
    const head = h("div", { class: "who" }, h("span", {}, `${st.name} 님`), h("span", { class: "muted" }, ` · ${done}/${list.length} 발표 완료${st.submittedAt ? " · 제출함" : ""}`));
    if (st.view === "review") return fill(main, head, nav, review(list));
    const t = list[st.cur];
    if (!t) return fill(main, head, nav, h("div", { class: "card" }, "평가할 발표가 없습니다."));
    const e = entry(t);
    const skip = h("input", { type: "checkbox", id: "skip", checked: e.skip, onchange: () => ((e.skip = skip.checked), changed(), render()) });
    const items = st.cfg.items.map((label, k) =>
      h(
        "div",
        { class: `item${e.skip ? " off" : ""}` },
        h("div", { class: "q" }, `${k + 1}. ${label}`),
        h(
          "div",
          { class: "scores", role: "radiogroup", "aria-label": label },
          st.cfg.scale.map((n) =>
            h(
              "button",
              {
                type: "button",
                class: `sc${e.v[k] === n ? " on" : ""}`,
                role: "radio",
                "aria-checked": String(e.v[k] === n),
                disabled: e.skip,
                onclick: () => {
                  e.v[k] = n;
                  changed();
                  render();
                },
              },
              String(n),
            ),
          ),
        ),
      ),
    );
    const tot = totalOf(t);
    fill(
      main,
      head,
      nav,
      h(
        "section",
        { class: "talk" },
        h("h2", {}, `${t.ord}번 발표`, h("span", { class: "pres" }, ` ${t.name}`)),
        t.topic ? h("p", { class: "topic", text: t.topic }) : null,
        h("label", { class: "skip" }, skip, " 듣지 못해 이 발표는 평가하지 않음"),
        items,
        h("p", { class: "sum" }, e.skip ? "평가하지 않음" : tot === null ? `${e.v.filter((n) => n !== null).length}/${st.cfg.items.length} 항목` : `합계 ${tot}점`),
        h(
          "div",
          { class: "pager" },
          h("button", { type: "button", disabled: st.cur === 0, onclick: () => ((st.cur -= 1), render(), window.scrollTo(0, 0)) }, "← 이전"),
          st.cur < list.length - 1 ? h("button", { type: "button", class: "primary", onclick: () => ((st.cur += 1), render(), window.scrollTo(0, 0)) }, "다음 발표 →") : h("button", { type: "button", class: "primary", onclick: () => ((st.view = "review"), render(), window.scrollTo(0, 0)) }, "확인하고 제출 →"),
        ),
      ),
    );
  }

  function review(list) {
    const missing = list.filter((t) => !doneOf(t));
    const err = h("p", { class: "err", hidden: true });
    const btn = h("button", { type: "button", class: "primary wide", disabled: missing.length > 0 }, st.submittedAt ? "고친 내용으로 다시 제출" : "제출");
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      btn.textContent = "제출 중…";
      clearTimeout(st.timer);
      try {
        const r = await call("/save", { session: st.session, answers: st.answers, submit: true });
        st.submittedAt = r.submittedAt;
        st.savedAt = r.savedAt;
        st.dirty = false;
        dropLocal();
        showBar();
        fill(main, h("div", { class: "card done" }, h("h2", {}, "제출했습니다. 감사합니다."), h("p", {}, "마감 전까지는 같은 이름·비밀번호로 다시 들어와 고칠 수 있습니다."), h("button", { type: "button", onclick: () => ((st.view = "review"), render()) }, "제출한 내용 보기")));
      } catch (e2) {
        if (e2.status === 401) return showLogin(e2.message);
        err.textContent = e2.message;
        err.hidden = false;
        btn.disabled = false;
        btn.textContent = "제출";
      }
    });
    return h(
      "section",
      { class: "card review" },
      h("h2", {}, "확인하고 제출"),
      h(
        "table",
        { class: "rv" },
        h("thead", {}, h("tr", {}, h("th", {}, "발표"), h("th", {}, "발표자"), h("th", {}, "합계"))),
        h(
          "tbody",
          {},
          list.map((t, i) => {
            const e = st.answers[t.ord];
            const tot = totalOf(t);
            return h("tr", { class: doneOf(t) ? "" : "miss", onclick: () => ((st.cur = i), (st.view = "talk"), render(), window.scrollTo(0, 0)) }, h("td", {}, `${t.ord}번`), h("td", {}, t.name), h("td", {}, e && e.skip ? "평가 안 함" : tot === null ? "덜 됨 ›" : `${tot}점`));
          }),
        ),
      ),
      missing.length ? h("p", { class: "err" }, `${missing.map((t) => t.ord).join(", ")}번 발표를 마저 채점해 주세요 (줄을 누르면 그 발표로 갑니다).`) : h("p", { class: "muted small" }, "제출해도 마감 전까지는 고칠 수 있습니다."),
      err,
      btn,
    );
  }

  // ------------------------------------------------------------ 자동 저장
  function changed() {
    st.dirty = true;
    keepLocal();
    queueSave(600);
  }
  function queueSave(ms) {
    clearTimeout(st.timer);
    st.timer = setTimeout(save, ms);
    showBar();
  }
  async function save() {
    if (!st.dirty || !st.session) return;
    if (st.saving) return queueSave(400);
    st.saving = true;
    st.dirty = false;
    showBar();
    try {
      const r = await call("/save", { session: st.session, answers: st.answers });
      st.savedAt = r.savedAt;
      st.err = "";
      st.retry = 0;
      if (!st.dirty) dropLocal();
    } catch (e) {
      st.dirty = true;
      if (e.status === 401) {
        st.saving = false;
        st.session = null;
        return showLogin(e.message);
      }
      if (e.code === "SURVEY_CLOSED") {
        st.saving = false;
        st.err = e.message;
        showBar();
        return fill(main, h("div", { class: "card warn" }, "평가가 마감되어 더 저장할 수 없습니다."));
      }
      st.err = navigator.onLine === false ? "인터넷이 끊겼습니다" : e.message;
      st.retry = Math.min(st.retry + 1, 6);
      queueSave(Math.min(30000, 1500 * 2 ** st.retry)); // 다시 시도 (점수는 이 기기에 남아 있음)
    } finally {
      st.saving = false;
      showBar();
    }
  }
  function showBar() {
    if (!st.session) return (bar.hidden = true);
    bar.hidden = false;
    bar.className = `savebar${st.err && st.dirty ? " bad" : ""}`;
    bar.textContent = st.saving ? "저장 중…" : st.dirty ? (st.err ? `저장 못 함 (${st.err}) — 다시 시도 중` : "저장 대기…") : st.savedAt ? `자동 저장됨 ${hm(st.savedAt)}` : "";
  }
  window.addEventListener("online", () => st.dirty && queueSave(0));
  window.addEventListener("beforeunload", (e) => {
    if (st.dirty) {
      e.preventDefault();
      e.returnValue = "";
    }
  });
  let toastT = null;
  function toast(msg) {
    let t = $("#toast");
    if (!t) document.body.append((t = h("div", { id: "toast", class: "toast" })));
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastT);
    toastT = setTimeout(() => (t.hidden = true), 4000);
  }

  boot();
})();
