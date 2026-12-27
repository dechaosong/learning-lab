'use strict';

// 浏览器和终端执行同一批公开测试。单课只检查一项，整体验收使用全部学习者代码。
function verify(app, data, lessons, number) {
  const lines = [];
  const check = (ok, reason) => { if (!ok) throw Error(reason); };
  if (number !== undefined && (!Number.isInteger(number) || number < 1 || number > lessons.length))
    throw Error('课号应为 1 到 ' + lessons.length);
  for (const [index, [name, , test]] of lessons.entries()) {
    if (number !== undefined && number !== index + 1) continue;
    try {
      const outcome = test(app, data, check);
      lines.push('第 ' + (index + 1) + ' 课通过 · ' + outcome);
    } catch (error) {
      throw Error('第 ' + (index + 1) + ' 课 ' + name + ' · ' + error.message);
    }
  }
  return lines.join('\n');
}

function workbook(name, create, data, lessons, main) {
  const app = create(data);
  const steps = lessons().map(([key, start]) => {
    const fn = app[key].toString();
    const answer = fn.replace(/\n  /g, '\n');
    const starter = answer.split('\n')[0] + '\n  ' + start.replaceAll('\n','\n  ') + '\n}';
    return {key, starter, answer, fn};
  });
  const initial = steps.map(s => s.starter);
  function source(drafts, single) {
    let program = create.toString();
    // 从原函数一次性切片，不让草稿中的相同字串影响下一课。
    const slots = steps.map((s, i) => ({...s, i, at:program.indexOf(s.fn)})).sort((a,b) => b.at - a.at);
    for (const {fn, at, i} of slots) {
      if (at < 0) throw Error('无法定位参考函数');
      if (!drafts || (single && single !== i + 1)) continue;
      const code = drafts[i].replaceAll('\n', '\n  ');
      program = program.slice(0, at) + code + program.slice(at + fn.length);
    }
    return ["'use strict';", '// 学习实验室 · ' + name + ' · 仅合成数据，无依赖',
      '// node ' + name + '.cjs check 1  检查第一课。省略课号检查全部。',
      program, lessons.toString(), verify.toString(),
      'const data = ' + JSON.stringify(data) + ';',
      'const app = ' + create.name + '(data);',
      'const check = n => verify(app, data, ' + lessons.name + '(), n);'].join('\n\n') + '\n';
  }
  function download(drafts) {
    return source(drafts) + '\n' + main.toString() + '\n' +
      'module.exports = {app, data, check};\n' +
      'if (require.main === module) {\n' +
      '  const args = process.argv.slice(2);\n' +
      '  try {\n' +
      "    if (args[0] === 'check') console.log(check(args[1] === undefined ? undefined : Number(args[1])));\n" +
      "    else if (args[0] === 'start') console.log(" +
        (name === 'radio' ? 'data.items, data.exposures.slice(0, 3)' : 'data.cases.Q01.task.goal, data.responses') + ');\n' +
      '    else ' + main.name + '(app, args);\n' +
      '  } catch (error) { console.error(error.message); process.exitCode = 1; }\n}\n';
  }
  return {name, app, data, steps, initial, source, download};
}

if (typeof module !== 'undefined') module.exports = workbook;
