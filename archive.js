(() => {
  "use strict";

  const months = Array.from({ length: 12 }, (_, i) => i);
  const pad = (number) => String(number).padStart(2, "0");
  const daysIn = (month) => new Date(2027, month + 1, 0).getDate();
  const monthKey = (month) => "2027-" + pad(month + 1);
  const dateKey = (month, day) => monthKey(month) + "-" + pad(day);
  const isMap = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
  const hasText = (value) => typeof value === "string" && value.trim().length > 0;
  const daysPattern = /^(m(?:[1-9]|1[0-4])|d[1-9]|e[1-7]|c5)$/;
  const monthPattern = /^2027-(0[1-9]|1[0-2])$/;
  const stages = [
    { key: "m", name: "晨间" }, { key: "d", name: "日间" },
    { key: "e", name: "夜间" }, { key: "c5", name: "行动" }
  ];

  function validDate(key) {
    if (!/^2027-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$/.test(key)) return false;
    return Number(key.slice(8)) <= daysIn(Number(key.slice(5, 7)) - 1);
  }

  function readRecord(value, pattern) {
    if (!isMap(value)) throw new Error("备份中的手记格式有误。");
    const clean = {};
    for (const [key, text] of Object.entries(value)) {
      if (!pattern.test(key)) continue;
      if (typeof text !== "string") throw new Error("备份中有无法读取的回答，请检查文件。");
      if (hasText(text)) clean[key] = text;
    }
    return clean;
  }

  function readBackup(source) {
    if (!isMap(source) || !isMap(source.days) || !isMap(source.compass) || !isMap(source.months)) {
      throw new Error("请选择从年度轨迹导出的 JSON 手记备份。");
    }
    const clean = { days: {}, compass: readRecord(source.compass, /^c[1236]$/), months: {} };
    for (const [key, fields] of Object.entries(source.days)) {
      if (!validDate(key)) continue;
      const answers = readRecord(fields, daysPattern);
      if (Object.keys(answers).length) clean.days[key] = answers;
    }
    for (const [key, fields] of Object.entries(source.months)) {
      if (!monthPattern.test(key)) continue;
      const answers = readRecord(fields, /^c4$/);
      if (Object.keys(answers).length) clean.months[key] = answers;
    }
    return clean;
  }

  function createElement(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function nonEmptyAnswers(record) {
    return Object.entries(record || {}).filter(([id, value]) => daysPattern.test(id) && hasText(value));
  }

  function dayExcerpt(answers) {
    const ordered = ["e1", "e4", "m14", "d6", "c5"];
    const picked = ordered.map(id => answers.find(pair => pair[0] === id)).find(Boolean) || answers[0];
    const stagesData = window.JOURNAL || {};
    const questions = [stagesData.morning, stagesData.daytime, stagesData.evening, stagesData.compass].filter(Array.isArray).flat();
    const prompt = questions.find(q => q.id === picked[0]);
    return [prompt ? prompt.title : "手记摘录", picked[1].trim()];
  }

  window.renderArchive = function renderArchive(host, options) {
    let records = options.records || { days: {}, months: {}, compass: {} };
    const selected = validDate(options.date || "") ? options.date : "2027-01-01";
    let month = Number(selected.slice(5, 7)) - 1;
    const root = createElement("section", "ar-view");
    host.replaceChildren(root);
    root.innerHTML = `
      <header class="ar-head">
        <div><p class="ar-year">2027</p><h1>年度轨迹</h1></div>
        <div class="ar-stat"><strong></strong><span>天有记录</span></div>
      </header>
      <div class="ar-layout">
        <section class="ar-calendar" aria-label="月历">
          <div class="ar-monthbar">
            <div class="ar-monthpick"><select aria-label="选择月份"></select><span aria-hidden="true">⌄</span></div>
            <div class="ar-arrows">
              <button type="button" data-step="-1" aria-label="上个月">←</button>
              <button type="button" data-step="1" aria-label="下个月">→</button>
            </div>
          </div>
          <div class="ar-week" aria-hidden="true"></div>
          <div class="ar-dates"></div>
          <div class="ar-legend"></div>
        </section>
        <section class="ar-notes">
          <div class="ar-noteshead"><h2>本月摘录</h2><span class="ar-notecount"></span></div>
          <div class="ar-entries"></div>
        </section>
      </div>
      <section class="ar-backup">
        <div><h2>手记备份</h2><p class="ar-location"></p><p>导入时仅补入空白，保留已有回答。</p></div>
        <div class="ar-actions">
          <button type="button" data-export>导出备份 <span aria-hidden="true">↓</span></button>
          <button type="button" data-import>导入备份 <span aria-hidden="true">↑</span></button>
          <input type="file" accept=".json,application/json" hidden aria-label="选择手记备份">
        </div>
        <p class="ar-status" role="status"></p>
      </section>`;

    const get = selector => root.querySelector(selector);
    const select = get("select");
    const dateGrid = get(".ar-dates");
    const entries = get(".ar-entries");
    const status = get(".ar-status");
    for (const i of months) select.add(new Option(i + 1 + " 月", String(i)));
    for (const label of ["一", "二", "三", "四", "五", "六", "日"]) get(".ar-week").append(createElement("span", "", label));
    for (const stage of stages) {
      const item = createElement("span", "ar-legenditem");
      item.append(createElement("i", "ar-dot ar-" + stage.key), stage.name);
      get(".ar-legend").append(item);
    }
    get(".ar-location").textContent = options.storageLabel || "记录保存在当前浏览器。";

    function paint() {
      const dates = Object.keys(records.days || {}).filter(key => validDate(key) && nonEmptyAnswers(records.days[key]).length).sort();
      const monthDates = dates.filter(key => key.startsWith(monthKey(month) + "-"));
      get(".ar-stat strong").textContent = String(dates.length);
      get(".ar-notecount").textContent = monthDates.length + " 天";
      select.value = String(month);
      get('[data-step="-1"]').disabled = month === 0;
      get('[data-step="1"]').disabled = month === 11;
      const offset = (new Date(2027, month, 1).getDay() + 6) % 7;
      dateGrid.replaceChildren();
      for (let i = 0; i < offset; i++) dateGrid.append(createElement("span", "ar-blank"));
      for (let day = 1; day <= daysIn(month); day++) {
        const iso = dateKey(month, day);
        const answers = nonEmptyAnswers(records.days?.[iso]);
        const recorded = stages.filter(stage => answers.some(([key]) => key.startsWith(stage.key)));
        const button = createElement("button", "ar-day" + (iso === selected ? " ar-current" : ""));
        button.type = "button";
        const detail = recorded.length ? recorded.map(s => s.name).join("、") + "有记录" : "暂无记录";
        button.setAttribute("aria-label", (month + 1) + "月" + day + "日，" + detail + "，打开手记");
        button.title = detail;
        button.dataset.date = iso;
        const dots = createElement("span", "ar-marks");
        dots.setAttribute("aria-hidden", "true");
        for (const stage of recorded) dots.append(createElement("i", "ar-dot ar-" + stage.key));
        button.append(createElement("span", "", String(day)), dots);
        dateGrid.append(button);
      }
      entries.replaceChildren();
      if (!monthDates.length) {
        const empty = createElement("div", "ar-empty");
        empty.append(createElement("p", "", "这一月还没有手记。"), createElement("span", "", "点选日历中的一天，写下第一条记录。"));
        entries.append(empty);
      }
      for (const iso of [...monthDates].reverse()) {
        const answers = nonEmptyAnswers(records.days[iso]);
        const [label, excerpt] = dayExcerpt(answers);
        const button = createElement("button", "ar-entry");
        button.type = "button";
        button.dataset.date = iso;
        const stamp = createElement("time", "ar-stamp", iso.slice(5).replace("-", "."));
        stamp.dateTime = iso;
        const body = createElement("span", "ar-body");
        body.append(createElement("small", "", label), createElement("span", "ar-excerpt", excerpt));
        button.append(stamp, body);
        entries.append(button);
      }
    }

    root.addEventListener("click", event => {
      const button = event.target.closest("button");
      if (!button || !root.contains(button)) return;
      if (button.dataset.date) options.openDay(button.dataset.date);
      if (button.dataset.step) {
        month = Math.max(0, Math.min(11, month + Number(button.dataset.step)));
        paint();
      }
    });
    select.addEventListener("change", () => { month = Number(select.value); paint(); });

    get("[data-export]").addEventListener("click", () => {
      try {
        const backup = { ...readBackup(records), format: "内观 2027", version: 1 };
        const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const anchor = createElement("a");
        const now = new Date();
        anchor.download = "内观 2027 手记备份 " + now.getFullYear() + "-" + pad(now.getMonth() + 1) + "-" + pad(now.getDate()) + ".json";
        anchor.href = url;
        root.append(anchor);
        anchor.click();
        anchor.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
        status.textContent = "备份文件已生成。";
      } catch {
        status.textContent = "导出未完成，请稍后再试。";
      }
    });

    const input = get('input[type="file"]');
    const importButton = get("[data-import]");
    importButton.addEventListener("click", () => input.click());
    input.addEventListener("change", async () => {
      const file = input.files[0];
      if (!file) return;
      input.value = "";
      importButton.disabled = true;
      try {
        const data = readBackup(JSON.parse(await file.text()));
        const merged = await options.onImport(data);
        if (isMap(merged) && isMap(merged.days)) records = merged;
        else if (isMap(options.records)) records = options.records;
        paint();
        status.textContent = "已合并备份，已有回答均已保留。";
      } catch (error) {
        status.textContent = error instanceof SyntaxError ? "文件不是有效的 JSON，请选择手记备份。" : (error.message || "导入未完成，请再试一次。");
      } finally {
        importButton.disabled = false;
      }
    });
    paint();
  };
})();
