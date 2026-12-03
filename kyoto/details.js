'use strict';

const channels = {
  block: 'ブロック', tenant: 'テナントイベント', internal: '社内イベント',
  post: '施行後訪問', existing: '既存会員', other: 'その他新規'
};
const kyotoMetrics = {
  "blockEventInvites": "イベントご案内件数",
  "tenantEventInvites": "イベントご案内件数",
  "existingEventInvites": "イベントご案内件数",
  "otherEventInvites": "イベントご案内件数",
  "internalReservations": "本日のイベントに向けてのリザべ獲得数",
  "internalReservedVisits": "リザべからの来館数",
  "internalFreeVisits": "フリー（一般来館）対応数"
};
const ranks = {
  S: '今月中に刈り取り可能', A: '来月中に刈り取り可能', B: '2か月以内に刈り取り可能'
};
const callMode = '架電（テレアポ）';
const visitMode = '施行後訪問';
const byId = id => document.getElementById(id);
const postGrid = byId('postApproach').closest('.grid2');
const residenceHelp = '個人情報保護の観点から、町名までの表記までに留めてください。例：（〇）XX区〇〇町　（✕）XX区〇〇町△△丁目□□番地';
const groups = [];

function activeValue(id) {
  const el = byId(id);
  if (!el || el.closest('[hidden]')) return '';
  const card = el.closest('.activity-card');
  return card && !card.classList.contains('active') ? '' : el.value;
}

function field(row, key, title, type, choices, help) {
  const wrapper = document.createElement('div');
  wrapper.className = 'field';
  const label = document.createElement('label');
  label.className = 'field-label required';
  label.textContent = title;
  const input = document.createElement(type === 'select' || type === 'textarea' ? type : 'input');
  input.id = row.id + '-' + key;
  label.htmlFor = input.id;
  input.dataset.key = key;
  if (type === 'select') {
    input.add(new Option('選択してください', ''));
    choices.forEach(choice => {
      const [value, text] = Array.isArray(choice) ? choice : [choice, choice];
      input.add(new Option(text, value));
    });
  } else if (type !== 'textarea') input.type = type;
  wrapper.append(label);
  if (help) {
    const note = document.createElement('div');
    note.className = 'help';
    note.textContent = help;
    wrapper.append(note);
  }
  wrapper.append(input);
  row.append(wrapper);
  return input;
}

function updateRow(row, group) {
  const get = key => row.querySelector('[data-key="' + key + '"]')?.value;
  const category = get('kind');
  const isLead = category === '見込み' || category === 'アポ';
  const isContact = group.mode !== 'lead';
  const appointed = get('outcome') === 'アポ獲得';
  const visible = {
    kind: true, name: isContact || Boolean(category), residence: isLead, member: isContact,
    outcome: isContact, rank: isLead || appointed, plan: category === 'アポ',
    date: category === 'アポ' && get('plan') === '予定日を選択する',
    reservation: category === 'リザべ', arrival: category === 'リザべ' && get('reservation') === '日時指定',
    revisit: appointed, memo: isContact || Boolean(category)
  };
  for (const input of row.querySelectorAll('[data-key]')) {
    const shown = visible[input.dataset.key];
    input.parentElement.hidden = !shown;
    input.disabled = !shown;
    input.required = shown;
  }
  if (!isContact) row.querySelector('[data-key="name"]').parentElement.querySelector('label').textContent =
    category === 'リザべ' ? 'お客様のお名前' : '名前';
  row.querySelector('[data-key="memo"]').parentElement.querySelector('label').textContent =
    category === 'リザべ' ? 'メモ（会話内容やお客様の家族構成や会員有無など）' : 'メモ（会話内容など）';
}

function createRow(group, number) {
  const row = document.createElement('div');
  row.className = 'prospect-detail';
  row.id = group.count.id + '-detail-' + number;
  const title = document.createElement('div');
  title.className = 'prospect-detail-title';
  title.textContent = group.title + ' ' + number;
  row.append(title);
  if (group.mode === 'lead') field(row, 'kind', '区分', 'select', ['見込み', 'アポ', 'リザべ']);
  field(row, 'name', group.mode === 'lead' ? '名前' : 'お客様の氏名', 'text');
  if (group.mode === 'lead') {
    field(row, 'residence', '居住地区', 'text', null, residenceHelp);
  } else {
    field(row, 'member', '会員区分', 'select', ['会員', '非会員']);
    const call = group.mode === 'call';
    field(row, 'outcome', call ? '架電結果' : '訪問結果', 'select', call ?
      ['不通', 'アポ獲得', '時間を空けて再架電', 'お断り', 'その他'] :
      ['契約獲得', 'アポ獲得', '不在', 'お断り', '再訪問（日時未定）', 'その他']);
    field(row, 'revisit', '再訪問予定日時', 'datetime-local');
  }
  field(row, 'rank', 'ランク', 'select',
    Object.entries(ranks).map(([key, label]) => [key, key + '（' + label + '）']));
  if (group.mode === 'lead') {
    field(row, 'plan', '次回訪問予定日', 'select',
      ['未定', ['予定日を選択する', '訪問予定日を選択する']]).value = '未定';
    field(row, 'date', '訪問予定日', 'date');
    field(row, 'reservation', 'リザべの日時', 'select', ['日時指定', '日時未指定']);
    field(row, 'arrival', '来館日時', 'datetime-local');
  }
  field(row, 'memo', 'メモ（会話内容など）', 'textarea');
  row.addEventListener('change', () => updateRow(row, group));
  updateRow(row, group);
  return row;
}

function addGroup(channel, mode, id, title) {
  const count = byId(id);
  const container = document.createElement('div');
  const card = byId('section-' + channel);
  card.append(container);
  const group = { channel, mode, count, title, card, container };
  groups.push(group);
  count.addEventListener('input', syncAllDetails);
}

function syncAllDetails() {
  const mode = byId('postMode').value;
  byId('postCalls').hidden = mode !== callMode;
  postGrid.hidden = mode !== visitMode;
  for (const group of groups) {
    const { count, container, card } = group;
    container.hidden = !card.classList.contains('active') || Boolean(count.closest('[hidden]'));
    if (container.hidden) continue;
    const n = count.valueAsNumber;
    if (count.validity.badInput || (count.value && (!Number.isSafeInteger(n) || n < 0))) continue;
    while (container.children.length < n) container.append(createRow(group, container.children.length + 1));
    while (container.children.length > (n || 0)) container.lastElementChild.remove();
  }
}

for (const channel of Object.keys(channels)) {
  if (channel === 'post') {
    addGroup(channel, 'call', 'postCallCount', '架電詳細');
    addGroup(channel, 'visit', 'postApproach', '訪問詳細');
  } else {
    addGroup(channel, 'lead', channel + 'Prospect', '見込み・アポ・リザべ詳細');
  }
}
byId('postMode').addEventListener('change', syncAllDetails);
syncAllDetails();

function validateReport() {
  syncAllDetails();
  const isPost = byId('section-post').classList.contains('active');
  byId('postMode').required = isPost;
  byId('postCallCount').required = isPost && byId('postMode').value === callMode;
  byId('postApproach').required = isPost && byId('postMode').value === visitMode;
  for (const el of byId('reportForm').querySelectorAll('input,select,textarea')) {
    if (el.disabled || el.closest('[hidden],.activity-card:not(.active)')) continue;
    if (el.required && (el.type === 'text' || el.type === 'textarea')) {
      el.setCustomValidity(el.value.trim() ? '' : '入力してください。');
    }
    if (!el.reportValidity()) return false;
  }
  return true;
}

function collectKyotoDetails() {
  const records = [], prospects = [], postAppointments = [], summary = [];
  const mode = activeValue('postMode');
  for (const [channel, label] of Object.entries(channels)) {
    if (!byId('section-' + channel).classList.contains('active')) continue;
    const lines = [];
    for (const [id, metric] of Object.entries(kyotoMetrics)) {
      if (id.startsWith(channel) && activeValue(id) !== '') lines.push(metric + '：' + activeValue(id) + '件');
    }
    if (channel === 'post') {
      lines.push('活動内容：' + byId('postMode').selectedOptions[0].textContent);
      if (mode === callMode) lines.push('施行後訪問架電数：' + activeValue('postCallCount') + '件');
    }
    for (const group of groups.filter(g => g.channel === channel && !g.container.hidden)) {
      for (const row of group.container.children) {
        const fields = Array.from(row.querySelectorAll('[data-key]:enabled'));
        const record = Object.fromEntries(fields.map(el => [el.dataset.key, el.value.trim()]));
        records.push({ channel: label, mode: group.mode, ...record });
        lines.push(row.firstElementChild.textContent);
        for (const el of fields) {
          const value = el.selectedOptions ? el.selectedOptions[0].textContent : el.value.trim();
          lines.push(el.labels[0].textContent + '：' + value);
        }
        if (group.mode !== 'lead' && record.outcome !== 'アポ獲得') continue;
        const kind = record.kind || 'アポ';
        const context = [kind, record.rank && record.rank + '（' + ranks[record.rank] + '）',
          record.member, record.reservation, record.arrival && '来館日時：' + record.arrival,
          record.revisit && '再訪問予定日時：' + record.revisit].filter(Boolean);
        const detail = {
          name: record.name || '', residence: record.residence || '', rank: record.rank || '',
          conversation: '【' + context.join('／') + '】' + record.memo,
          nextVisitPlan: record.revisit ? '予定日を選択する' : record.plan || (kind === 'アポ' ? '未定' : '対象外'),
          nextVisitDate: record.revisit || record.date || ''
        };
        prospects.push(detail);
        if (channel === 'post') postAppointments.push(detail);
      }
    }
    if (lines.length) summary.push('■ ' + label + '\n' + lines.join('\n'));
  }
  return { records, prospects, postAppointments, summary: summary.join('\n\n') };
}
