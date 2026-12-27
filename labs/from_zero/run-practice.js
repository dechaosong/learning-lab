'use strict';

// 学习者的代码只在无同源权限的临时 frame 内运行。Worker 独立线程可被限时终止。
// frame 的程序固定，用户输入作为消息传给 Worker，绝不放进页面 HTML。
function runPractice(code) {
  return new Promise(resolve => {
    const frame = document.createElement('iframe');
    frame.hidden = true;
    frame.sandbox = 'allow-scripts';
    frame.title = '离线练习检查';
    frame.srcdoc = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; worker-src blob:; connect-src \'none\'">' +
      '<script>onmessage = ({data}) => {' +
      'const done = value => parent.postMessage(value, "*");' +
      'try {const worker = new Worker(URL.createObjectURL(new Blob([data], {type:"text/javascript"})));' +
      'worker.onmessage = event => {worker.terminate(); done(event.data)};' +
      'worker.onerror = e => {e.preventDefault(); worker.terminate(); done({ok:false, text:e.message})};' +
      'setTimeout(()=>{worker.terminate();done({ok:false,text:"超过 3 秒，请检查循环停止条件。"})},3000);' +
      '}catch(e){done({ok:false,text:e.message})}};<\/script>';
    const timer = setTimeout(() => finish({ok:false,text:'未能启动检查。可下载代码，在 Node.js 中检查。'}), 5000);
    function finish(result) {
      clearTimeout(timer);
      window.removeEventListener('message', receive);
      frame.remove();
      resolve(result);
    }
    function receive(event) {
      if (event.source !== frame.contentWindow || typeof event.data?.text !== 'string') return;
      finish({ok:event.data.ok === true, text:event.data.text.slice(0, 3000), value:event.data.value});
    }
    window.addEventListener('message', receive);
    frame.onload = () => frame.contentWindow.postMessage(code, '*');
    document.body.append(frame);
  });
}

if (typeof module !== 'undefined') module.exports = runPractice;
