(function () {
  'use strict';

  const prefixes = [
    { token: 'A', teacherX: 0.5, studentX: 0.5 },
    { token: 'B', teacherX: 0.8, studentX: 0.5 }
  ];

  // Each argument is P(X); P(Y) is its complement in this two-token fixture.
  function binaryKL(x, y) {
    return x * Math.log(x / y) + (1 - x) * Math.log((1 - x) / (1 - y));
  }

  function comparePrefixes(source, direction, u) {
    const probabilityA = source === 'student' ? 0.25 : 0.75;
    const visited = u < probabilityA ? 0 : 1;
    const branches = prefixes.map((prefix, i) => {
      const loss = direction === 'forward'
        ? binaryKL(prefix.teacherX, prefix.studentX)
        : binaryKL(prefix.studentX, prefix.teacherX);
      return { ...prefix, loss, probability: i === 0 ? probabilityA : 1 - probabilityA };
    });
    const expected = branches.reduce((total, branch) => total + branch.probability * branch.loss, 0);
    return { probabilityA, visited, branches, expected };
  }

  if (typeof module !== 'undefined') module.exports = { comparePrefixes };
  if (typeof document === 'undefined') return;

  const id = key => document.getElementById(key);
  const source = id('opdSource'), direction = id('opdDirection'), noise = id('opdNoise');
  const cards = [...id('opdBranches').querySelectorAll('article')];
  const links = [...id('opdFork').querySelectorAll('path')];
  const percentage = value => Math.round(100 * value) + '%';
  const nat = x => x.toFixed(3);

  function update() {
    const u = Number(noise.value) / 100;
    const state = comparePrefixes(source.value, direction.value, u);
    id('opdU').textContent = u.toFixed(2);
    id('opdIntervalA').style.width = percentage(state.probabilityA);
    id('opdIntervalA').textContent = 'A · ' + percentage(state.probabilityA);
    id('opdIntervalB').textContent = 'B · ' + percentage(1 - state.probabilityA);
    id('opdMarker').style.left = percentage(u);
    state.branches.forEach((branch, i) => {
      const card = cards[i], active = i === state.visited, dest = i === 0 ? 25 : 75;
      card.dataset.visited = String(active);
      card.querySelector('[data-path]').textContent = active ? '本次到达' : '本次未到';
      for (const [name, probability] of [['teacher', branch.teacherX], ['student', branch.studentX]]) {
        const row = card.querySelector('[data-model="' + name + '"]');
        row.querySelector('i').style.width = percentage(probability);
        row.querySelector('[data-probability]').textContent = 'X ' + percentage(probability) + ' · Y ' + percentage(1 - probability);
      }
      card.querySelector('[data-loss]').textContent = nat(branch.loss) + ' nat';
      links[i].setAttribute('d', 'M ' + u * 100 + ' 0 C ' + u * 100 + ' 12, ' + dest + ' 9, ' + dest + ' 24');
      links[i].classList.toggle('opd-active', active);
    });
    const reached = state.branches[state.visited], [a, b] = state.branches;
    const divergence = direction.value === 'forward' ? 'KL(教师 ∥ 学生)' : 'KL(学生 ∥ 教师)';
    id('opdBoth').textContent = `A 路损失为零。教师采样时 B 路贡献 0.25 × ${nat(b.loss)} ≈ ${nat(0.25 * b.loss)} nat，学生采样时为 0.75 × ${nat(b.loss)} ≈ ${nat(0.75 * b.loss)} nat。移动 u 只改变这次访问的路径。`;
    id('opdVisit').textContent = '这次在前缀 ' + reached.token + ' 上算 ' + divergence + '，得到 ' + nat(reached.loss) + ' nat。';
    id('opdMean').textContent = '第二位置的期望损失 = ' + percentage(a.probability) + ' × ' + nat(a.loss) +
      ' + ' + percentage(b.probability) + ' × ' + nat(b.loss) + ' ≈ ' + nat(state.expected) + ' nat。';
  }

  source.addEventListener('change', update);
  direction.addEventListener('change', update);
  noise.addEventListener('input', update);
  update();
})();
