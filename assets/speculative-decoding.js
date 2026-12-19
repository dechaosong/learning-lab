(function (root) {
  'use strict';

  const tokens = ['A', 'B', 'C'];
  const presets = {
    mixed: { draft: [60, 30, 10], target: [20, 50, 30] },
    equal: { draft: [20, 50, 30], target: [20, 50, 30] },
    disjoint: { draft: [100, 0, 0], target: [0, 70, 30] }
  };

  const probabilities = weights => weights.map(weight => weight / 100);

  function allocation(draft, target) {
    const kept = target.map((p, i) => Math.min(p, draft[i]));
    const missing = target.map((p, i) => p - kept[i]);
    const rejection = missing.reduce((sum, mass) => sum + mass, 0);
    const residual = rejection > 0 ? missing.map(mass => mass / rejection) : null;
    return { kept, missing, rejection, residual };
  }

  function draw(distribution, uniform) {
    let cumulative = 0;
    for (let i = 0; i < distribution.length; i++) {
      cumulative += distribution[i];
      if (uniform < cumulative) return i;
    }
    throw new Error('抽样点超出概率分布');
  }

  // The learner replays one fixed draft AB, with a different target at each prefix.
  function replay(firstUniform, secondUniform, drawUniform) {
    const prefixes = [presets.mixed, { draft: [20, 60, 20], target: [30, 30, 40] }];
    const uniforms = [firstUniform, secondUniform];
    const output = [];
    for (let position = 0; position < prefixes.length; position++) {
      const {draft, target} = prefixes[position];
      const proposed = position; // A at the initial prefix, then B given A.
      const threshold = Math.min(1, target[proposed] / draft[proposed]);
      if (uniforms[position] < threshold) {
        output.push({ token: tokens[proposed], role: 'accepted' });
      } else {
        const replacement = draw(allocation(probabilities(draft), probabilities(target)).residual, drawUniform);
        output.push({ token: tokens[replacement], role: 'corrected' });
        return output;
      }
    }
    const bonus = draw([0.1, 0.2, 0.7], drawUniform);
    output.push({ token: tokens[bonus], role: 'bonus' });
    return output;
  }

  if (typeof module !== 'undefined') module.exports = { allocation, replay };
  if (typeof document === 'undefined') return;

  const byId = id => document.getElementById(id);
  const percent = x => Math.round(x * 100) + '%';
  function box(tag, className, value) {
    const element = document.createElement(tag);
    element.className = className;
    if (value !== undefined) element.textContent = value;
    return element;
  }

  function bar(label, portions, total) {
    const row = box('div', 'spec-bar-row');
    row.append(box('span', 'spec-bar-label', label));
    const track = box('span', 'spec-track');
    track.setAttribute('aria-hidden', 'true');
    for (const [style, fraction] of portions) {
      const fill = box('i', 'spec-fill ' + style);
      fill.style.width = (fraction * 100) + '%';
      track.append(fill);
    }
    row.append(track, box('span', 'spec-percent', percent(total)));
    return row;
  }

  function renderMass() {
    const preset = presets[byId('specPreset').value];
    const draft = probabilities(preset.draft);
    const target = probabilities(preset.target);
    const {kept, missing, rejection, residual} = allocation(draft, target);
    const exact = byId('specRule').value === 'residual';
    const repaired = exact ? missing : target.map(p => p * rejection);
    const rows = tokens.map((token, i) => {
      const group = box('div', 'spec-token-group');
      group.append(box('strong', 'spec-name', token),
        bar('草稿 q', [['draft', draft[i]]], draft[i]),
        bar('目标 p', [['target', target[i]]], target[i]),
        bar('最终输出', [['kept', kept[i]], ['repaired', repaired[i]]], kept[i] + repaired[i]),
        box('small', 'spec-breakdown', '直接接受 ' + percent(kept[i]) + ' + 拒绝后补入 ' + percent(repaired[i])));
      return group;
    });
    byId('specBars').replaceChildren(...rows);
    const clause = !residual ? '每个候选都会被接受，补抽分布无需定义。' :
      (exact ? '发生拒绝时，A、B、C 的补抽概率依次为 ' + residual.map(percent).join('、') + '。' :
        '发生拒绝时，直接按目标 p 重抽。请逐格比较输出和目标。');
    byId('specMassReadout').textContent = '拒绝概率 ' + percent(rejection) + '。' + clause;
  }

  const roles = {accepted: '接受草稿', corrected: '拒绝后补抽', bonus: '目标模型加抽'};
  function renderReplay() {
    const first = Number(byId('specU1').value) / 100;
    const second = Number(byId('specU2').value) / 100;
    const output = replay(first, second, 0.65);
    byId('specValue1').textContent = first.toFixed(2);
    byId('specValue2').textContent = second.toFixed(2);
    const firstRejected = output[0].role === 'corrected';
    byId('specU2').disabled = firstRejected;
    const secondRejected = !firstRejected && output[1].role === 'corrected';
    const status = [
      firstRejected ? '拒绝 A（u₁ = ' + first.toFixed(2) + ' ≥ 1/3 ≈ 0.333）' : '接受 A（u₁ = ' + first.toFixed(2) + ' < 1/3 ≈ 0.333）',
      firstRejected ? '丢弃 B（前置 A 已拒）' : secondRejected ? '拒绝 B（u₂ = ' + second.toFixed(2) + ' ≥ 1/2 = 0.500）' : '接受 B（u₂ = ' + second.toFixed(2) + ' < 1/2 = 0.500）',
      firstRejected || secondRejected ? '跳过加抽' : '从 p(·|AB) 加抽'
    ];
    const states = [firstRejected ? 'reject' : 'accept', firstRejected ? 'discard' : secondRejected ? 'reject' : 'accept', output.length === 3 ? 'bonus' : 'discard'];
    byId('specPath').querySelectorAll('li').forEach((item, i) => {
      item.dataset.state = states[i];
      item.querySelector('strong').textContent = status[i];
    });
    byId('specEmitted').replaceChildren(...output.map(item => {
      const cell = box('span', 'spec-emitted ' + item.role);
      cell.append(box('b', '', item.token), box('small', '', roles[item.role]));
      return cell;
    }));
    const prefix = output.map(item => item.token).join('');
    byId('specReplayReadout').textContent = firstRejected ? '第一位就拒绝。原来按 A 算出的后续分数随草稿一起作废；下一轮从前缀 ' + prefix + ' 继续。' :
      secondRejected ? '保留已经接受的 A，在前缀 A 上补抽第二位。下一轮从 ' + prefix + ' 继续。' :
      '两位都接受。目标模型在前缀 AB 上的分布仍然有效，多发一位后从 ' + prefix + ' 继续。';
    const interval = firstRejected ? '起点缺口 B [0, 1/2)，C [1/2, 1)'
      : secondRejected ? '前缀 A 的缺口 A [0, 1/3)，C [1/3, 1)'
      : '前缀 AB 的目标分布 A [0, 0.1)，B [0.1, 0.3)，C [0.3, 1)';
    byId('specReplayReadout').textContent += ' ' + interval + '。抽样点 0.65 落在 C 区间。';

  }

  if (!byId('specPreset')) return;
  byId('specPreset').addEventListener('change', renderMass);
  byId('specRule').addEventListener('change', renderMass);
  byId('specU1').addEventListener('input', renderReplay);
  byId('specU2').addEventListener('input', renderReplay);
  renderMass();
  renderReplay();
})(typeof globalThis === 'undefined' ? this : globalThis);
