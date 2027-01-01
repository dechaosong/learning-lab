'use strict';

// Start with: node labs/model_workshop/serve.cjs [lamp-step-80.json]
const fs = require('node:fs');
const http = require('node:http');
const {loadModel, infer} = require('../../assets/model-extension.js');
const host = '127.0.0.1';

function loadFile(path) {
  if (!path) return loadModel();
  const file = fs.statSync(path);
  if (!file.isFile() || file.size > 131072) throw Error('请指定不超过 128 KiB 的恢复文件');
  return loadModel(JSON.parse(fs.readFileSync(path, 'utf8')));
}

function createService(model) {
  return http.createServer(async (req, res) => {
    function reply(status, data) {
      res.writeHead(status, {'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store'});
      res.end(JSON.stringify(data));
    }
    if (req.headers.origin !== undefined || req.headers.host !== host + ':' + req.socket.localPort)
      return reply(403, {error:'仅接受本机终端调用'});
    if (req.url !== '/generate') return reply(404, {error:'路径应为 /generate'});
    if (req.method !== 'POST') return reply(405, {error:'请使用 POST'});
    if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json')
      return reply(415, {error:'请求体应为 application/json'});
    let body = '';
    req.setEncoding('utf8');
    try {
      for await (const chunk of req) {
        body += chunk;
        if (Buffer.byteLength(body) > 1024) return reply(413, {error:'请求体超过 1024 字节'});
      }
      const input = JSON.parse(body);
      if (!input || typeof input !== 'object' || Array.isArray(input) ||
          Object.keys(input).some(k => !['prompt','limit','mode'].includes(k)))
        throw Error('只接受包含 prompt 和可选 limit、mode 的对象');
      const {prompt, limit = 7, mode = 'cache'} = input;
      const {text, stop, steps, rows} = infer(model, prompt, limit, mode);
      reply(200, {step:model.step, mode, text, tokens:steps.map(s => s.token), stop, rows});
    } catch (error) {
      reply(400, {error:error instanceof SyntaxError ? '请求体不是有效 JSON' : error.message});
    }
  });
}

if (require.main === module) {
  try {
    const model = loadFile(process.argv[2]);
    const server = createService(model);
    server.on('error', error => { console.error(error.message); process.exitCode = 1; });
    server.listen(0, host, () => {
      const url = 'http://' + host + ':' + server.address().port + '/generate';
      console.log((process.argv[2] ? '已恢复' : '默认训练完成') + '，累计 ' + model.step + ' 步。按 Ctrl+C 停止。');
      console.log('请在另一个终端运行以下命令。自定义语料可把红灯换成词表内的字。');
      console.log(`curl --noproxy '*' -H 'Content-Type: application/json' -d '{"prompt":"红灯","limit":7,"mode":"cache"}' ${url}`);
    });
  } catch (error) {
    console.error('未启动服务。' + error.message);
    process.exitCode = 1;
  }
}

module.exports = {loadFile, createService};
